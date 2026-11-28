import {
  ApplicationRef,
  InjectionToken,
  Injector,
  NgModule,
  Signal,
  createNgModule,
  inject,
  isSignal,
  signal,
} from '@angular/core';
import { StateSource, deepComputed, getState } from '@ngrx/signals';

/**
 * The type of the (non-public) STATE_SOURCE symbol, derived from the public StateSource type.
 * Avoids deep imports into @ngrx/signals, which are not resolvable in newer versions
 * (package exports / bundled typings) nor with `moduleResolution: "bundler"`.
 */
type StateSourceKey = keyof StateSource<object>;

/**
 * A utility type to create a mock of a SignalStore for testing purposes.
 * Has the same representations as the real store, except the STATE_SOURCE symbol is removed.
 */
export type MockSignalStore<T extends new (...args: unknown[]) => unknown> =
  Omit<InstanceType<T>, StateSourceKey>;

type AnyFn = (...args: any[]) => unknown;

/**
 * Keys probed by promises, serializers, test runners and frameworks to detect special objects.
 * The withoutInitialValues Proxy must not auto-mock them, otherwise e.g. the mock would be
 * treated as a thenable (awaiting it would never resolve) or as a custom equality matcher.
 */
const IGNORED_PROBE_KEYS: ReadonlySet<string> = new Set([
  'then',
  'toJSON',
  'asymmetricMatch',
  'jasmineToString',
  '$$typeof',
  'nodeType',
]);

/**
 * A factory creating the mock for a non-overridden store method, e.g. `() => vi.fn()`.
 * Receives the name of the mocked method.
 */
export type MethodMockFactory = (methodName: string) => AnyFn;

type MethodKeys<T> = {
  [K in keyof T]: T[K] extends AnyFn
    ? T[K] extends Signal<unknown>
      ? never
      : K
    : never;
}[keyof T];

type SelectorKeys<T> = {
  [K in keyof T]: T[K] extends Signal<unknown> ? K : never;
}[keyof T];

type PropertyKeys<T> = Exclude<keyof T, MethodKeys<T> | SelectorKeys<T>>;

/**
 * A utility type to extract the selectors of a signal store.
 */
export type MockSelectorOverrides<T> = Partial<Pick<T, SelectorKeys<T>>>;

/**
 * A utility type to extract the plain properties of a signal store.
 */
export type MockPropertyOverrides<T> = Partial<Pick<T, PropertyKeys<T>>>;

/**
 * A utility type to extract the methods of a signal store and convert them to mocks.
 */
export type MockMethodOverrides<T> = Partial<{
  [K in MethodKeys<T>]: T[K] extends (...args: infer A) => infer R
    ? (...args: A) => R
    : never;
}>;

/**
 * Defaults for createSignalStoreMock, settable for a whole test project via configureSignalStoreMock.
 */
export type SignalStoreMockConfig = {
  /**
   * How members that are not explicitly overridden behave when `withoutInitialValues` is true.
   * - `'mock'` (default): lazily auto-mocked as methods.
   * - `'undefined'`: evaluate to `undefined`.
   * - `'throw'`: accessing them throws an error naming the missing member.
   *
   * Has no effect when the store is initialized.
   */
  unknownMembers?: 'mock' | 'undefined' | 'throw';
  methodMockFactory?: MethodMockFactory;
};

type SignalStoreMockOptions<T> = SignalStoreMockConfig & {
  overrideSelectors?: MockSelectorOverrides<T>;
  overrideProperties?: MockPropertyOverrides<T>;
  overrideMethods?: MockMethodOverrides<T>;
  providers?: Array<
    | { provide: unknown; useFactory: (...args: unknown[]) => unknown }
    | InjectionToken<unknown>
  >;
  withoutInitialValues?: boolean;
};

let globalConfig: SignalStoreMockConfig = {};

/**
 * Sets defaults for every subsequent createSignalStoreMock call, e.g. once in a test setup file
 * (Vitest `setupFiles`, Jest `setupFilesAfterEnv`, or the Karma test entry).
 * Merges with previously configured values. Options passed to createSignalStoreMock take precedence.
 */
export function configureSignalStoreMock(config: SignalStoreMockConfig): void {
  globalConfig = { ...globalConfig, ...config };
}

/**
 * Removes all defaults set via configureSignalStoreMock.
 */
export function resetSignalStoreMockConfig(): void {
  globalConfig = {};
}

/**
 * createSignalStoreMock
 * ---------------------
 * Builds a lightweight mock instance of an @ngrx/signals SignalStore.
 *
 * What it does:
 * 1. Instantiates the provided store class (storeConstructor).
 * 2. Extracts its current plain state via getState.
 * 3. Mocks every inject() calls without the injection context (in case of an injected dependency in the withMethods).
 * 4. Wraps every top-level state property in a signal (signalifiedState).
 * 5. Applies selector overrides (overrideSelectors):
 *    - All overridden selector entries are returned the provided signals.
 *    - So in the tests calling the set method on the provided signal will update the value in the store.
 * 6. Creates a deepComputed signal (deepSignal) that unwraps those selector signals to
 *    expose a read-only DeepSignal as how the real store would.
 *    This keeps dependency tracking so updates propagate.
 * 7. Attaches method overrides (overrideMethods) as supplied mock instances to mock the withMethods functions.
 * 8. Copies plain properties from the store and applies property overrides.
 * 9. Auto-mocks any remaining functions (that are not signals).
 *    - Uses the `methodMockFactory` option if provided (e.g. `() => vi.fn()`).
 *    - Otherwise detects availability of (in order of priority) vi.fn() (Vitest with `globals: true`), jest.fn() or jasmine.createSpy().
 *    - If none is available, creates a no-op stub: () => {}.
 * 10. Returns the composite object typed as MockSignalStore<T> (original instance shape minus STATE_SOURCE).
 * 11. Supports additional providers to be injected in the withState factory function in case the withState is resolved
 *     with an injected factory function. You can use the InjectionToken directly or a provider with the useFactory.
 * 12. Mocks ApplicationRef to return the mocked Injector so that withRootGuard assumes the store is provided in root.
 * 13. Supports auto-disabling lifecycle hooks when combined with the `withOptionalHooks` feature in the store definition.
 * 14. Supports a `withoutInitialValues` option to skip the store constructor and feature factories entirely. In this mode, injected dependencies are not resolved, explicit overrides are applied, and any other accessed member is lazily auto-mocked as a method (including unoverridden properties, since they cannot be distinguished from methods without running the constructor). Symbols and well-known probe keys (e.g. `then`, `toJSON`, `asymmetricMatch`) are not auto-mocked, so the mock is not mistaken for a promise or a matcher.
 *     The `unknownMembers` option (`'mock'` by default, `'undefined'` or `'throw'`) controls how unoverridden members behave in this mode.
 * 15. Supports project-wide defaults for `unknownMembers` and `methodMockFactory` via `configureSignalStoreMock` (e.g. in a test setup file).
 *     Options passed to createSignalStoreMock take precedence; `resetSignalStoreMockConfig` removes the defaults.
 *
 * Why deepComputed?
 * - It returns a DeepSignal just like the real SignalStore.
 * - Consumers expecting the real store read selectors like plain values through
 *   the deep signal; tests can still mutate underlying signals directly.
 *
 * Typing details:
 * - MockSelectorOverrides<T>: signal-valued keys (selectors/state slices). Use `deepComputed` for complex objects.
 * - MockPropertyOverrides<T>: plain, non-signal and non-method properties, including values from `withProps`.
 * - MockMethodOverrides<T>: only method keys, each replaced by a provided jasmine, jest or vitest mock.
 *
 * **Important Limitations:**
 * - When a SignalStore is instantiated, its onInit() lifecycle hook is always executed.
 *   This means that using withHooks in Signal Stores during testing can trigger unintended side effects.
 *   To avoid this, use withOptionalHooks instead — it behaves the same as withHooks, but will automatically skip lifecycle hooks.
 * - When the withComputed method contains dependency injection, the injected service is replaced by an empty object due to the mocked injector. In this case, you have two options:
 *   Mock the service manually and provide it in the providers array of createSignalStoreMock.
 *   Or use the safer withoutInitialValues option, which ensures that the signal store constructor is not called.
 *
 * @example
 * Typical usage:
 * ```typescript
 * const MyStore = signalStore(
 *   // Optional: lifecycle hooks can be auto-disabled in the mock using withOptionalHooks instead of withHooks
 *   withOptionalHooks(() => ({
 *     onInit: () => { ... }
 *   })),
 *   withState({ status: Status.Initial, error?: { code: number, message: string } }),
 *   withMethods(store => ({update: ...}) )
 * );
 *
 * const status = signal(Status.Initial);
 * const error = signal<{ code: number; message: string } | undefined>(undefined);
 * const update = **jest, vitest or jasmine spy**;
 *
 * const store = createSignalStoreMock(MyStore, {
 *   overrideSelectors: { status, deepComputed(error) },
 *   overrideMethods: { update }
 * });
 *
 * status.set(Status.Ready); // mutate
 * expect(store.update).toHaveBeenCalled();
 * ```
 *
 * ### If the withState is using an injected factory function:
 * ```typescript
 * const initialInjectedState = {
 *   featureString: 'initial',
 *   featureNumber: 0,
 * };
 *
 * const INJECTED_STATE = new InjectionToken<{
 *   featureString: string;
 *   featureNumber: number;
 * }>('InjectedState', {
 *   factory: () => initialInjectedState,
 * });
 *
 * const MyStore = signalStore(
 *   withState(() => inject(INJECTED_STATE)),
 *   ...
 * );
 *
 * // Option A — pass the InjectionToken with the factory function:
 * const mockA = createSignalStoreMock(MyStore, {
 *   providers: [INJECTED_STATE]
 * });
 *
 * // Option B — pass a provider with useFactory (explicit):
 * const mockB = createSignalStoreMock(MyStore, {
 *   providers: [{provide: INJECTED_STATE, useFactory: () => initialInjectedState}],
 * });
 * ```
 *
 * ### Using an explicit method mock factory (e.g. Vitest without `globals: true`):
 * ```typescript
 * import { vi } from 'vitest';
 *
 * const mock = createSignalStoreMock(MyStore, {
 *   methodMockFactory: () => vi.fn(),
 * });
 * ```
 *
 * @typeParam T - The constructor type of the store being mocked.
 * @param storeConstructor The concrete SignalStore class to mock.
 * @param overrides Optional selector, property, method, and/or provider overrides.
 * @returns A mock store object mirroring the public API (minus STATE_SOURCE).
 */
export function createSignalStoreMock<
  T extends new (...args: unknown[]) => any,
>(
  storeConstructor: T,
  overrides?: SignalStoreMockOptions<MockSignalStore<T>>,
): MockSignalStore<T> {
  const methodMockFactory =
    overrides?.methodMockFactory ?? globalConfig.methodMockFactory;
  let tempInstance: any;

  if (overrides?.withoutInitialValues) {
    const mock: any = Object.assign(
      {},
      overrides.overrideSelectors,
      overrides.overrideMethods,
      overrides.overrideProperties,
    );

    const unknownMembers =
      overrides.unknownMembers ?? globalConfig.unknownMembers ?? 'mock';

    return new Proxy(mock, {
      get(target, prop: string | symbol) {
        if (prop in target) {
          return target[prop];
        }
        if (typeof prop === 'symbol' || IGNORED_PROBE_KEYS.has(prop)) {
          return undefined;
        }
        switch (unknownMembers) {
          case 'undefined':
            return undefined;
          case 'throw':
            // Probed by Angular's injector on factory-provided values; stores never define it.
            if (prop === 'ngOnDestroy') {
              return undefined;
            }
            throw new Error(
              `createSignalStoreMock: "${prop}" was accessed but not overridden. ` +
                `Provide it via overrideSelectors, overrideMethods or overrideProperties ` +
                `(withoutInitialValues is true and unknownMembers is 'throw').`,
            );
          default:
            return (target[prop] = createMethodMock(prop, methodMockFactory));
        }
      },
      set(target, prop: string | symbol, value) {
        target[prop] = value;
        return true;
      },
    }) as MockSignalStore<T>;
  }

  @NgModule()
  class ProxyModule {
    constructor() {
      tempInstance = new storeConstructor();
    }
  }

  const providerMap = new Map<
    unknown,
    { provide: unknown; useFactory: (...args: unknown[]) => unknown }
  >();
  for (const providerEntry of overrides?.providers ?? []) {
    if (providerEntry instanceof InjectionToken) {
      const prov = (
        providerEntry as InjectionToken<unknown> & {
          ɵprov?: { factory?: AnyFn };
        }
      ).ɵprov;
      const factory = prov?.factory;
      if (typeof factory !== 'function') {
        throw new Error(
          `Cannot use InjectionToken without factory in createSignalStoreMock: ${providerEntry.toString()}`,
        );
      }
      providerMap.set(providerEntry, {
        provide: providerEntry,
        useFactory: factory,
      });
    } else {
      providerMap.set(providerEntry.provide, providerEntry);
    }
  }

  // To make sure the withRootGuard assumes the store provided in root, we need to mock ApplicationRef to return the mocked Injector
  providerMap.set(ApplicationRef, {
    provide: ApplicationRef,
    useFactory: () => {
      return {
        injector: inject(Injector),
      };
    },
  });

  const mockedInjector = Injector.create({ providers: [] });
  mockedInjector.get = (token: unknown): unknown => {
    const match = providerMap.get(token);
    if (match) {
      return match.useFactory();
    }
    return {};
  };

  createNgModule(ProxyModule, mockedInjector);

  // Plain state (only withState slices) to keep initial values
  const initialState = getState(tempInstance);
  const signalifiedState = {};
  for (const key of Object.keys(
    initialState,
  ) as (keyof typeof initialState)[]) {
    Object.defineProperty(signalifiedState, key, {
      value: signal(initialState[key]),
      enumerable: true,
      writable: true,
    });
  }

  // Add computed selectors (signals) not present in initialState
  for (const key of Object.keys(
    tempInstance,
  ) as (keyof typeof tempInstance)[]) {
    const value = tempInstance[key];
    if (isSignal(value) && !(key in signalifiedState)) {
      try {
        // retain original computed signal value without the computation
        Object.defineProperty(signalifiedState, key, {
          value: signal(value()),
          enumerable: true,
          writable: true,
        });
      } catch (error: unknown) {
        const original =
          error instanceof Error ? error : new Error(String(error));
        original.message =
          `${original.message}\n\nThis most probably occurred because of an unresolved initial state in a withState that is using a factory function. ` +
          `Provide the factory function or the InjectionToken in the 'providers' argument of createSignalStoreMock so it can be resolved during mock creation.`;
        throw original;
      }
    }
  }

  const stateWithOverrides = {
    ...signalifiedState,
    ...(overrides?.overrideSelectors || {}),
  };
  const deepSignal = deepComputed(() => {
    const unwrapped = {};
    for (const key of Object.keys(
      stateWithOverrides,
    ) as (keyof typeof stateWithOverrides)[]) {
      Object.defineProperty(unwrapped, key, {
        value: (stateWithOverrides[key] as Signal<unknown>)(),
        writable: true,
        enumerable: true,
      });
    }
    return unwrapped;
  });

  const overrideMethods = overrides?.overrideMethods;
  const overrideProperties = overrides?.overrideProperties;

  for (const key in tempInstance) {
    const value = tempInstance[key];

    if (overrideMethods && key in overrideMethods) {
      Object.defineProperty(deepSignal, key, {
        value: overrideMethods[key as keyof typeof overrideMethods],
        writable: true,
        enumerable: true,
      });
    } else if (typeof value === 'function' && !isSignal(value)) {
      Object.defineProperty(deepSignal, key, {
        value: createMethodMock(key, methodMockFactory),
        writable: true,
        enumerable: true,
      });
    } else if (!isSignal(value)) {
      Object.defineProperty(deepSignal, key, {
        value:
          overrideProperties && key in overrideProperties
            ? overrideProperties[key as keyof typeof overrideProperties]
            : value,
        writable: true,
        enumerable: true,
      });
    }
  }
  return deepSignal as unknown as MockSignalStore<T>;
}

/**
 * The (optional) globals exposed by the supported test runners.
 */
type TestRunnerGlobals = {
  vi?: { fn?: unknown };
  jest?: { fn?: unknown };
  jasmine?: { createSpy?: unknown };
};

function createMethodMock(
  key: string,
  methodMockFactory?: MethodMockFactory,
): AnyFn {
  if (methodMockFactory) {
    return methodMockFactory(key);
  }
  // Create a usable mock for methods. Prefer Vitest, Jest or Jasmine spies if available
  // so consumers can use spy assertions directly. Fall back to a no-op function.
  const { vi, jest, jasmine }: typeof globalThis & TestRunnerGlobals =
    globalThis;
  try {
    // Vitest exposes a `vi` global with `fn` when `globals: true` (default in Angular's unit-test builder).
    if (typeof vi?.fn === 'function') {
      return vi.fn();
    }
    // Jest exposes a `jest` global with `fn`.
    if (typeof jest?.fn === 'function') {
      return jest.fn();
    }
    // Jasmine provides jasmine.createSpy(name)
    if (typeof jasmine?.createSpy === 'function') {
      return jasmine.createSpy(key);
    }
  } catch {
    // Fall through to the no-op function
  }
  // Last resort: return a simple function that can be spied on later
  return () => {};
}
