# Ngx Signals Plus

Additional Signals to improve developer experience.

## Usage

### BindableSignal:

Originally designed as a replacement for Angular's toSignal, it can also be used to convert an Observable into a Signal. However, unlike toSignal, it supports lazy binding, can be unbound at any time, and can even be bound to other Signals. For more details, check out this **[article](https://medium.com/p/3aab51fb0cca)** on Medium.

```ts
@Component({
  selector: "app-loader",
  standalone: true,
  imports: [],
  template: `
    @for (comp of subComponents(); track $index) {
      <div>...</div>
    }
  `,
})
export class LoaderComponent implements OnInit {
  readonly url = input.required<string>();

  private readonly httpClient = inject(HttpClient);

  readonly subComponents: BindableSignal<string[]> = bindable(["default sub component"]);

  ngOnInit(): void {
    this.subComponents.bindTo(this.httpClient.get<string[]>(this.url()));
  }
}
```

### EventSignal & signalFromEvent:

EventSignal is a special type of signal that comes with two additional methods: attachActivator and deactivate. It’s also the return type of signalFromEvent, a function inspired by the popular fromEvent function in RxJs. However, signalFromEvent goes beyond the basics, offering enhanced functionality and returning a signal. Here are some of its standout features:

- Signal-based Targets: Perfect for scenarios using viewChild(), it dynamically adds or removes event listeners based on the truthiness of the target signal.
- Dynamic Event Names: Supports signal-based event names or collections of event names, allowing for the flexible addition and removal of listeners for multiple event types.
- Efficient Deactivation: Event listeners can be deactivated and reactivated with a boolean, a Signal<boolean>, or an Observable<boolean>. Deactivation also removes the event listener, making it more performance-friendly than simply using the filter operator, which blocks emissions but keeps the event listener active.

To demonstrate its functionality, imagine implementing a signal<{ x: number, y: number }> to update the transform property of a child element based on the mouse's position while dragging it. For a more detailed walkthrough, check out this **[article](https://medium.com/p/8138c57353d6)** on Medium.

```ts
type EventTypes = "mousedown" | "mousemove" | "mouseup";

@Component({
  selector: "app-child",
  standalone: true,
  imports: [],
  template: "<p>Text is now draggable!</p>",
})
export class ChildComponent {}

@Component({
  selector: "app-root",
  standalone: true,
  imports: [ChildComponent],
  template: `
    <h1>Hello, Event Signal Fan Club</h1>
    @if (enableViewChild()) {
      <div>
        <app-child [style]="dragCoordinates()"></app-child>
      </div>
    }
  `,
})
export class AppComponent implements OnInit {
  enableViewChild = signal(false);

  viewChildSignal = viewChild(ChildComponent, {
    read: ElementRef<ChildComponent>,
  });
  private readonly activator = signal(false);

  private readonly currentlyListenedType = signal<EventTypes | EventTypes[]>("mousedown");

  private readonly dragSignal = signalFromEvent<MouseEvent, { x: number; y: number }>(this.currentlyListenedType, {
    target: this.viewChildSignal,
    tap: (event) => {
      if (event.type === "mousedown") {
        this.currentlyListenedType.set(["mousemove", "mouseup"]);
      } else if (event.type === "mouseup") {
        this.enableViewChild.set(false);
        this.currentlyListenedType.set("mousedown");
      }
    },
    resultSelector: (event) => {
      return {
        x: event?.pageX ?? 80,
        y: event?.pageY ?? 100,
      };
    },
    initialValue: { x: 80, y: 100 },
  });

  readonly dragCoordinates = computed(() => {
    return `transform: translate(${this.dragSignal().x - 30}px, ${this.dragSignal().y - 30}px)`;
  });

  constructor() {
    this.dragSignal.attachActivator(this.activator);

    signalFromEvent("click", {
      activate: true,
      tap: () => {
        this.enableViewChild.set(true);
      },
    });
  }

  ngOnInit(): void {
    this.activator.set(true);
  }
}
```

### toBehaviorObservable:

This implementation closely resembles the original toObservable() but introduces a few key differences:

- Always up-to-date initial value: The initial value is provided by a custom operator called lazyStartWith, which evaluates the signal at subscription time. This guarantees that the emitted value is the latest signal state, even if the signal was updated just before subscribing.
- Effect created on subscription: The Angular effect that tracks signal changes is only created when the observable is subscribed to. This avoids premature signal access, unnecessary effect binding and updates.
- Hot observable via shareReplay: To avoid creating a new effect for every subscriber, and to ensure consistent initial value delivery, the observable is transformed into a hot stream using shareReplay({ bufferSize: 1, refCount: true }).

Together, these changes make the implementation behave very similarly to a BehaviorSubject: it always has a current value, emits it synchronously on subscription, and continues to emit updates reactively. Hence the name: toBehaviorObservable.

Use toBehaviorObservable() exactly as you would use toObservable(), but with the added benefit of having the latest initial value.
For a more detailed walkthrough, check out this **[article](https://medium.com/p/d6b2b1fa70a8)** on Medium.

### createSignalStoreMock:

Builds a lightweight mock instance of an @ngrx/signals SignalStore. For an explanation and example, check out this **[article](https://medium.com/p/ead7dbe84694)** on Medium.

What it does:

1.  Instantiates the provided store class (storeConstructor).
2.  Extracts its current plain state via getState.
3.  Mocks every inject() calls without the injection context (in case of an injected dependency in the withMethods).
4.  Wraps every top-level state property in a signal (signalifiedState).
5.  Applies selector overrides (overrideSelectors):
    - All overridden selector entries are returned the provided signals.
    - So in the tests calling the set method on the provided signal will update the value in the store.
6.  Creates a deepComputed signal (deepSignal) that unwraps those selector signals to
    expose a read-only DeepSignal as how the real store would.
    This keeps dependency tracking so updates propagate.
7.  Attaches method overrides (overrideMethods) as supplied mock instances to mock the withMethods functions.
8.  Copies plain properties from the store, including properties added by withProps, and applies overrideProperties.
9.  Auto-mocks any remaining functions (that are not signals).
    - Uses the `methodMockFactory` option if provided (e.g. `() => vi.fn()`).
    - Otherwise detects availability of (in order of priority) vi.fn() (Vitest with `globals: true`), jest.fn() or jasmine.createSpy().
    - If none is available, creates a no-op stub: () => {}.
10. Returns the composite object typed as MockSignalStore<T> (original instance shape minus STATE_SOURCE).
11. Supports additional providers to be injected in the withState factory function in case the withState is resolved with an injected factory function. You can use the InjectionToken directly or a provider with the useFactory.
12. Mocks ApplicationRef to return the mocked Injector so that `withRootGuard` assumes the store is provided in root.
13. Supports auto-disabling lifecycle hooks when combined with the `withOptionalHooks` feature in the store definition.
14. Supports a `withoutInitialValues` option to skip the store constructor and feature factories entirely. In this mode, injected dependencies are not resolved, explicit overrides are applied, and any other accessed member is lazily auto-mocked as a method. Symbols and well-known probe keys (e.g. `then`, `toJSON`, `asymmetricMatch`) are not auto-mocked, so the mock is not mistaken for a promise or a matcher.
    - Use the `unknownMembers` option to choose how unoverridden members behave in this mode: `'mock'` (default) auto-mocks them, `'undefined'` leaves them `undefined` and `'throw'` throws an error naming the missing member.
15. Supports project-wide defaults for `unknownMembers` and `methodMockFactory` via `configureSignalStoreMock` (see below). Options passed to `createSignalStoreMock` take precedence.

Why deepComputed?

- It returns a DeepSignal just like the real SignalStore.
- Consumers expecting the real store read selectors like plain values through
  the deep signal; tests can still mutate underlying signals directly.

Typing details:

- MockSelectorOverrides<T>: signal-valued keys (selectors/state slices). Use `deepComputed` for complex objects.
- MockPropertyOverrides<T>: plain, non-signal and non-method properties, including values from `withProps`.
- MockMethodOverrides<T>: only method keys, each replaced by a provided jasmine, jest or vitest mock.

⚠️ **Important Limitations:**

- When a SignalStore is instantiated, its onInit() lifecycle hook is always executed. This means that using withHooks in Signal Stores during testing can trigger unintended side effects. To avoid this, use withOptionalHooks instead — it behaves the same as withHooks, but will automatically skip lifecycle hooks.
- When the withComputed method contains dependency injection, the injected service is replaced by an empty object due to the mocked injector. In this case, you have two options:
  - Mock the service manually and provide it in the providers array of createSignalStoreMock.
  - Or use the safer withoutInitialValues option, which ensures that the signal store constructor is not called.
- With `withoutInitialValues`, properties from `withProps` are not created or injected. Since properties cannot be distinguished from methods without running the constructor, unoverridden properties are auto-mocked as methods too. Provide needed properties explicitly with `overrideProperties`.

Typical usage:

```ts
const MyStore = signalStore(
  // Optional: lifecycle hooks can be auto-disabled in the mock using withOptionalHooks instead of withHooks
  withOptionalHooks(() => ({
    onInit: () => { ... }
  })),
  withState({ status: Status.Initial, error?: { code: number, message: string } }),
  withMethods(store => ({update: ...}))
);

const status = signal(Status.Initial);
const error = signal<{ code: number; message: string } | undefined>(undefined);
const update = **jest, vitest or jasmine spy**;

const store = createSignalStoreMock(MyStore, {
  overrideSelectors: { status, deepComputed(error) },
  overrideMethods: { update }
});

status.set(Status.Ready); // mutate
expect(store.update).toHaveBeenCalled();
```

If the withState is using an injected factory function:

```ts
const initialInjectedState = {
  featureString: 'initial',
  featureNumber: 0,
};

const INJECTED_STATE = new InjectionToken<{
  featureString: string;
  featureNumber: number;
}>('InjectedState', {
  factory: () => initialInjectedState,
});

const MyStore = signalStore(
  withState(() => inject(INJECTED_STATE)),
  ...
);

// Option A — pass the InjectionToken with the factory function:
const mockA = createSignalStoreMock(MyStore, {
  providers: [INJECTED_STATE] // will resolve INJECTED_STATE.ɵprov.factory() during mock creation
});

// Option B — pass a provider with useFactory (explicit):
const mockB = createSignalStoreMock(MyStore, {
  providers: [
    {
      provide: INJECTED_STATE,
      useFactory: () => initialInjectedState, // value used as initial state input
    },
  ],
});
```

Using Vitest (e.g. Angular's `@angular/build:unit-test` builder):

- With `globals: true` (the default of Angular's unit-test builder), non-overridden methods are automatically mocked with `vi.fn()`.
- Without Vitest globals, pass a `methodMockFactory` (also usable to customize the mocks for any other test runner):

```ts
import { vi } from "vitest";

const store = createSignalStoreMock(MyStore, {
  methodMockFactory: () => vi.fn(),
});

store.update();
expect(store.update).toHaveBeenCalled();
```

Project-wide defaults:

Call `configureSignalStoreMock` once in a test setup file (e.g. Vitest `setupFiles`, Jest `setupFilesAfterEnv` or the Karma test entry) to set defaults for every mock in the project. Calls merge with previously configured values, options passed to `createSignalStoreMock` take precedence, and `resetSignalStoreMockConfig` removes all defaults.

```ts
// test-setup.ts
import { vi } from "vitest";
import { configureSignalStoreMock } from "ngx-signals-plus/test-mocks";

configureSignalStoreMock({
  methodMockFactory: () => vi.fn(),
  unknownMembers: "throw",
});
```

### withOptionalHooks:

Conditionally applies lifecycle hooks to a SignalStore, allowing them to be disabled via an injection token.

This feature behaves like `withHooks`, but adds support for disabling hooks — useful for only running
the hooks for a certain provider, testing or mocking scenarios. Combined with the `createSignalStoreMock`, it
auto-disables hooks when creating and using the mock store without manually providing the `DISABLE_HOOKS` injection token.

If the `DISABLE_HOOKS` injection token is provided with a truthy value, the hooks will be skipped entirely.

```ts
withOptionalHooks((store) => ({
  onInit: () => console.log("Store initialized"),
  onDestroy: () => console.log("Store destroyed"),
}));

// OR

withOptionalHooks({
  onInit: () => console.log("Store initialized"),
  onDestroy: () => console.log("Store destroyed"),
});
```

### withRootGuard:

Prevents accidental re-provisioning of a root-injected SignalStore in components or feature modules.

This feature is intended to be used with globally provided SignalStores - ({ providedIn: 'root' }).
When applied, it throws an error if the store is instantiated with any injector other than the root injector.

This helps enforce singleton usage and avoids subtle bugs caused by multiple instances of the same store.

```ts
return signalStore(
  { providedIn: "root" },
  withRootGuard(),
  withState({
    count: 1,
  }),
);
```
