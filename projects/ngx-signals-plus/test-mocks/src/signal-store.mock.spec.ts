import {
  computed,
  inject,
  Injectable,
  InjectionToken,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import {
  deepComputed,
  signalStore,
  signalStoreFeature,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { withEntities } from '@ngrx/signals/entities';
import {
  MockPropertyOverrides,
  MockSelectorOverrides,
  MockSignalStore,
  configureSignalStoreMock,
  createSignalStoreMock,
  resetSignalStoreMockConfig,
} from './signal-store.mock';
import { TestBed } from '@angular/core/testing';
import {
  withRootGuard,
  withOptionalHooks,
} from '../../signal-store-plus/public-api';
import { of } from 'rxjs';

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

@Injectable({ providedIn: 'root' })
class TestService {
  increment() {
    //do nothing
  }
}

type FakeMockLibrary = {
  fn: () => () => void;
  createdMocks: Array<() => void>;
};

const testRunnerGlobals: typeof globalThis & {
  vi?: FakeMockLibrary;
  jest?: FakeMockLibrary;
} = globalThis;

function createFakeMockLibrary(): FakeMockLibrary {
  const createdMocks: Array<() => void> = [];
  return {
    createdMocks,
    fn: () => {
      const mockFn = () => {};
      createdMocks.push(mockFn);
      return mockFn;
    },
  };
}

describe('createSignalStoreMock', () => {
  let exampleStore: ReturnType<typeof createSignalStore>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

  const resetTestRunnerGlobals = () => {
    testRunnerGlobals.vi = undefined;
    testRunnerGlobals.jest = undefined;
  };

  beforeEach(() => {
    resetTestRunnerGlobals();
    // Build a real signal store class with state, computed selectors and methods
    exampleStore = createSignalStore();
  });

  afterEach(() => {
    resetTestRunnerGlobals();
    resetSignalStoreMockConfig();
  });

  it('should expose same selector and method keys (minus STATE_SOURCE symbol)', () => {
    const mock = createSignalStoreMock(exampleStore, {
      providers: [
        { provide: INJECTED_STATE, useFactory: () => initialInjectedState },
      ],
    });

    // No unexpected loss of selectors
    expect(mock.count).toBeDefined();
    expect(mock.status).toBeDefined();
    expect(mock.nested).toBeDefined();
    expect(mock.nested.value).toBeDefined();
    expect(mock.double).toBeDefined();
    expect(mock.statusLength).toBeDefined();

    // No unexpected loss of signal store feature selectors
    expect(mock.featureString).toBeDefined();
    expect(mock.featureNumber).toBeDefined();
    expect(mock.isFeatureStringEmpty).toBeDefined();
    expect(mock.isFeatureNumberPositive).toBeDefined();

    // No unexpected loss of entity manager store feature selectors
    expect(mock.entities).toBeDefined();
    expect(mock.entityMap).toBeDefined();

    // Methods are mocked
    expect(typeof mock.setStatus).toBe('function');
    expect(typeof mock.increment).toBe('function');

    // Signal store feature methods are mocked
    expect(typeof mock.setFeatureString).toBe('function');
    expect(typeof mock.incrementFeatureNumber).toBe('function');

    // Entity manager store feature methods are mocked
    expect(typeof mock.addEntity).toBe('function');
    expect(typeof mock.removeEntity).toBe('function');

    // Props are inherited
    expect(typeof mock.anObservable.subscribe).toBe('function');
  });

  it('should inherit the initial values', (done) => {
    const safeExampleStore = createSignalStore(true);

    const mock = createSignalStoreMock(safeExampleStore, {
      providers: [INJECTED_STATE],
    });
    let storeInstance: InstanceType<typeof safeExampleStore>;
    TestBed.runInInjectionContext(() => {
      storeInstance = new safeExampleStore();

      expect(mock.count()).toBe(storeInstance.count());
      expect(mock.status()).toBe(storeInstance.status());
      expect(mock.nested()).toBe(storeInstance.nested());
      expect(mock.nested.value()).toBe(storeInstance.nested.value());
      expect(mock.double()).toBe(storeInstance.double());
      expect(mock.statusLength()).toBe(storeInstance.statusLength());

      // Signal store feature selectors
      expect(mock.featureString()).toBe(storeInstance.featureString());
      expect(mock.featureNumber()).toBe(storeInstance.featureNumber());
      expect(mock.isFeatureStringEmpty()).toBe(
        storeInstance.isFeatureStringEmpty(),
      );
      expect(mock.isFeatureNumberPositive()).toBe(
        storeInstance.isFeatureNumberPositive(),
      );

      // Entity manager store feature selectors are empty initially
      expect(mock.entities()).toEqual([]);
      expect(mock.entityMap()).toEqual({});
      done();
    });
  });

  it('should inherit and override properties', () => {
    const dependency = new TestService();
    const mock = createSignalStoreMock(exampleStore, {
      providers: [
        INJECTED_STATE,
        { provide: TestService, useFactory: () => dependency },
      ],
    });
    const inheritedValues: number[] = [];
    mock.anObservable.subscribe((value) => inheritedValues.push(value));

    expect(inheritedValues).toEqual([1, 2, 3]);
    expect(mock.aDependency).toBe(dependency);

    const observableOverride = of(4, 5);
    const propertyOverrides = {
      anObservable: observableOverride,
    } satisfies MockPropertyOverrides<MockSignalStore<typeof exampleStore>>;

    const overriddenMock = createSignalStoreMock(exampleStore, {
      overrideProperties: propertyOverrides,
      providers: [
        INJECTED_STATE,
        { provide: TestService, useFactory: () => dependency },
      ],
    });
    expect(overriddenMock.anObservable).toBe(observableOverride);

    const overriddenWithoutInitialValues = createSignalStoreMock(exampleStore, {
      overrideProperties: propertyOverrides,
      withoutInitialValues: true,
    });
    expect(overriddenWithoutInitialValues.anObservable).toBe(
      observableOverride,
    );
    expect(overriddenWithoutInitialValues.aDependency).not.toBe(dependency);
  });

  it('should create jest method mocks if jest is available', () => {
    const execTest = (withoutInitialValues: boolean) => {
      const jest = createFakeMockLibrary();
      testRunnerGlobals.jest = jest;
      const mock = createSignalStoreMock(exampleStore, {
        providers: [INJECTED_STATE],
        withoutInitialValues,
      });

      expect(jest.createdMocks).toContain(mock.setStatus);
      expect(jest.createdMocks).toContain(mock.increment);
    };

    execTest(false);
    execTest(true);
  });

  it('should create vitest method mocks if vitest globals are available', () => {
    const execTest = (withoutInitialValues: boolean) => {
      const vi = createFakeMockLibrary();
      testRunnerGlobals.vi = vi;
      const mock = createSignalStoreMock(exampleStore, {
        providers: [INJECTED_STATE],
        withoutInitialValues,
      });

      expect(vi.createdMocks).toContain(mock.setStatus);
      expect(vi.createdMocks).toContain(mock.increment);
    };

    execTest(false);
    execTest(true);
  });

  it('should prioritize vitest over jest when both globals are available', () => {
    const execTest = (withoutInitialValues: boolean) => {
      const vi = createFakeMockLibrary();
      const jest = createFakeMockLibrary();
      testRunnerGlobals.vi = vi;
      testRunnerGlobals.jest = jest;
      const mock = createSignalStoreMock(exampleStore, {
        providers: [INJECTED_STATE],
        withoutInitialValues,
      });

      expect(vi.createdMocks).toContain(mock.setStatus);
      expect(jest.createdMocks).toEqual([]);
    };

    execTest(false);
    execTest(true);
  });

  it('should use the provided methodMockFactory for non-overridden methods', () => {
    const execTest = (withoutInitialValues: boolean) => {
      const factoryMocks = new Map<string, jasmine.Spy>();
      const methodMockFactory = jasmine
        .createSpy('methodMockFactory')
        .and.callFake((name: string) => {
          const spy = jasmine.createSpy(name);
          factoryMocks.set(name, spy);
          return spy;
        });
      const increment = jasmine.createSpy('increment');

      const mock = createSignalStoreMock(exampleStore, {
        providers: [INJECTED_STATE],
        overrideMethods: { increment },
        withoutInitialValues,
        methodMockFactory,
      });

      expect(mock.increment).toBe(increment);
      expect(mock.setStatus).toBe(factoryMocks.get('setStatus'));
      expect(methodMockFactory).toHaveBeenCalledWith('setStatus');
      expect(methodMockFactory).not.toHaveBeenCalledWith('increment');
    };

    execTest(false);
    execTest(true);
  });

  it('should apply globally configured defaults with per-call precedence', () => {
    const globalFactory = jasmine
      .createSpy('globalFactory')
      .and.callFake(() => () => {});
    configureSignalStoreMock({ methodMockFactory: globalFactory });
    configureSignalStoreMock({ unknownMembers: 'throw' });

    const initialized = createSignalStoreMock(exampleStore, {
      providers: [INJECTED_STATE],
    });
    expect(globalFactory).toHaveBeenCalledWith('setStatus');
    expect(typeof initialized.setStatus).toBe('function');

    const throwing = createSignalStoreMock(exampleStore, {
      withoutInitialValues: true,
    });
    expect(() => throwing.setStatus).toThrowError(/"setStatus"/);

    const callFactory = jasmine
      .createSpy('callFactory')
      .and.callFake(() => () => {});
    const perCall = createSignalStoreMock(exampleStore, {
      withoutInitialValues: true,
      unknownMembers: 'mock',
      methodMockFactory: callFactory,
    });
    perCall.setStatus('loading');
    expect(callFactory).toHaveBeenCalledWith('setStatus');

    resetSignalStoreMockConfig();
    expect(
      createSignalStoreMock(exampleStore, { withoutInitialValues: true })
        .setStatus,
    ).toEqual(jasmine.any(Function));
  });

  it('should apply the unknownMembers strategy without initial values', () => {
    const increment = jasmine.createSpy('increment');
    const methodMockFactory = jasmine
      .createSpy('methodMockFactory')
      .and.callFake(() => () => {});

    const undefinedMock = createSignalStoreMock(exampleStore, {
      withoutInitialValues: true,
      unknownMembers: 'undefined',
      overrideMethods: { increment },
      methodMockFactory,
    });
    expect(undefinedMock.increment).toBe(increment);
    expect(undefinedMock.setStatus).toBeUndefined();
    expect(undefinedMock.anObservable).toBeUndefined();
    expect(methodMockFactory).not.toHaveBeenCalled();

    const throwingMock = createSignalStoreMock(exampleStore, {
      withoutInitialValues: true,
      unknownMembers: 'throw',
      overrideMethods: { increment },
    });
    const record = throwingMock as unknown as Record<string, unknown>;
    expect(throwingMock.increment).toBe(increment);
    expect(record['then']).toBeUndefined();
    expect(record['ngOnDestroy']).toBeUndefined();
    expect(() => throwingMock.anObservable).toThrowError(
      /"anObservable" was accessed but not overridden/,
    );
  });

  it('should not auto-mock symbols and probe keys without initial values', async () => {
    const methodMockFactory = jasmine
      .createSpy('methodMockFactory')
      .and.callFake(() => () => {});

    const mock = createSignalStoreMock(exampleStore, {
      withoutInitialValues: true,
      methodMockFactory,
    });
    const record = mock as unknown as Record<PropertyKey, unknown>;

    expect(record[Symbol.iterator]).toBeUndefined();
    for (const key of [
      'then',
      'toJSON',
      'asymmetricMatch',
      'jasmineToString',
      '$$typeof',
      'nodeType',
    ]) {
      expect(record[key]).withContext(key).toBeUndefined();
    }
    expect(methodMockFactory).not.toHaveBeenCalled();
    expect(await Promise.resolve(mock)).toBe(mock);
    expect(JSON.stringify(mock)).toBe('{}');
  });

  // local setup is using jasmine for tests
  it('should create jasmine mocks for non-overridden methods', () => {
    const execTest = (withoutInitialValues: boolean) => {
      const mock = createSignalStoreMock(exampleStore, {
        providers: [INJECTED_STATE],
        withoutInitialValues,
      });

      mock.setStatus('loading');
      expect(mock.setStatus).toHaveBeenCalledWith('loading');
      expect(mock.increment).not.toHaveBeenCalled();

      mock.increment();
      expect(mock.increment).toHaveBeenCalledTimes(1);

      // Signal store feature methods
      mock.setFeatureString('newString');
      expect(mock.setFeatureString).toHaveBeenCalledWith('newString');
      expect(mock.incrementFeatureNumber).not.toHaveBeenCalled();
      mock.incrementFeatureNumber();
      expect(mock.incrementFeatureNumber).toHaveBeenCalledTimes(1);

      // Entity manager store feature methods
      mock.addEntity(1, 'Entity1');
      expect(mock.addEntity).toHaveBeenCalledWith(1, 'Entity1');
      expect(mock.removeEntity).not.toHaveBeenCalled();
      mock.removeEntity(1);
      expect(mock.removeEntity).toHaveBeenCalledWith(1);
    };

    execTest(false);
    execTest(true);
  });

  it('should allow overriding selectors with signals', () => {
    const execTest = (withoutInitialValues: boolean) => {
      const statusOverride = signal<'idle' | 'loading' | 'ready'>('loading');
      const countOverride = signal(10);
      const doubleOverride = signal(5);
      const nestedValueOverride = signal(99);
      const nestedOverride = deepComputed(() => ({
        value: nestedValueOverride(),
      }));

      const featureNumberOverride = signal(42);
      const featureStringOverride = signal('overridden');
      const isFeatureNumberPositiveOverride = signal(true);
      const isFeatureStringEmptyOverride = signal(false);

      const entity = { id: 1, text: 'Test Entity', completed: false };
      const entitiesOverride = signal<
        Array<{ id: number; text: string; completed: boolean }>
      >([entity]);
      const entityMapOverride = signal<{
        [id: number]: { id: number; text: string; completed: boolean };
      }>({
        1: entity,
      });

      const selectorOverrides = {
        status: statusOverride,
        count: countOverride,
        double: doubleOverride,
        nested: nestedOverride,
        featureNumber: featureNumberOverride,
        featureString: featureStringOverride,
        isFeatureNumberPositive: isFeatureNumberPositiveOverride,
        isFeatureStringEmpty: isFeatureStringEmptyOverride,
        entities: entitiesOverride,
        entityMap: entityMapOverride,
      } satisfies MockSelectorOverrides<MockSignalStore<typeof exampleStore>>;

      const mock = createSignalStoreMock(exampleStore, {
        overrideSelectors: selectorOverrides,
        providers: [INJECTED_STATE],
        withoutInitialValues,
      });

      // Identity preserved
      expect(mock.status()).toBe(statusOverride());
      expect(mock.count()).toBe(countOverride());
      expect(mock.double()).toBe(doubleOverride());
      expect(mock.nested().value).toBe(nestedValueOverride());

      expect(mock.featureNumber()).toBe(featureNumberOverride());
      expect(mock.featureString()).toBe(featureStringOverride());
      expect(mock.isFeatureNumberPositive()).toBe(
        isFeatureNumberPositiveOverride(),
      );
      expect(mock.isFeatureStringEmpty()).toBe(isFeatureStringEmptyOverride());

      expect(mock.entities()).toBe(entitiesOverride());
      expect(mock.entityMap()).toBe(entityMapOverride());

      // Reactive updates propagate
      statusOverride.set('ready');
      countOverride.set(11);
      doubleOverride.set(9);
      nestedValueOverride.set(100);

      featureNumberOverride.set(43);
      featureStringOverride.set('newString');
      isFeatureNumberPositiveOverride.set(false);
      isFeatureStringEmptyOverride.set(true);

      const updatedEntity = { id: 1, text: 'Updated Entity', completed: true };
      entitiesOverride.set([updatedEntity]);
      entityMapOverride.set({ 1: updatedEntity });

      expect(mock.status()).toBe('ready');
      expect(mock.count()).toBe(11);
      expect(mock.double()).toBe(9);
      expect(mock.nested().value).toBe(100);

      expect(mock.featureNumber()).toBe(43);
      expect(mock.featureString()).toBe('newString');
      expect(mock.isFeatureNumberPositive()).toBe(false);
      expect(mock.isFeatureStringEmpty()).toBe(true);

      expect(mock.entities()).toEqual([updatedEntity]);
      expect(mock.entityMap()).toEqual({ 1: updatedEntity });
    };

    execTest(false);
    execTest(true);
  });

  it('should override methods with provided mocks', () => {
    const execTest = (withoutInitialValues: boolean) => {
      let incrementCalls = 0;
      const incrementOverride = () => {
        incrementCalls++;
      };
      let status = '';
      const setStatusOverride = (s: string) => {
        status = s;
      };
      let featureString = '';
      const setFeatureStringOverride = (s: string) => {
        featureString = s;
      };
      let incrementFeatureNumberCalls = 0;
      const incrementFeatureNumberOverride = () => {
        incrementFeatureNumberCalls++;
      };
      let entity = { id: 0, name: '' };
      const addEntityOverride = (id: number, name: string) => {
        entity.id = id;
        entity.name = name;
      };
      let removedEntityId = 0;
      const removeEntityOverride = (id: number) => {
        removedEntityId = id;
      };
      const mock = createSignalStoreMock(exampleStore, {
        overrideMethods: {
          increment: incrementOverride,
          setStatus: setStatusOverride,
          setFeatureString: setFeatureStringOverride,
          incrementFeatureNumber: incrementFeatureNumberOverride,
          addEntity: addEntityOverride,
          removeEntity: removeEntityOverride,
        },
        providers: [INJECTED_STATE],
        withoutInitialValues,
      });

      mock.setStatus('loading');
      expect(status).toBe('loading');
      mock.increment();
      expect(incrementCalls).toBe(1);

      // Signal store feature methods
      mock.setFeatureString('feature');
      expect(featureString).toBe('feature');
      mock.incrementFeatureNumber();
      expect(incrementFeatureNumberCalls).toBe(1);

      // Entity manager store feature methods
      mock.addEntity(2, 'Entity2');
      expect(entity).toEqual({ id: 2, name: 'Entity2' });
      mock.removeEntity(2);
      expect(removedEntityId).toBe(2);

      const reassignedIncrement = jasmine.createSpy('reassignedIncrement');
      mock.increment = reassignedIncrement;
      mock.increment();
      expect(mock.increment).toBe(reassignedIncrement);
      expect(incrementCalls).toBe(1);
    };

    execTest(false);
    execTest(true);
  });

  it('should expose overrides as enumerable members without initial values', () => {
    const increment = jasmine.createSpy('increment');
    const count = signal(3);

    const mock = createSignalStoreMock(exampleStore, {
      withoutInitialValues: true,
      overrideMethods: { increment },
      overrideSelectors: { count },
    });

    expect({ ...mock }).toEqual(
      jasmine.objectContaining({ increment, count }),
    );
  });

  it('should reflect signal updates after resubscription-like reads', () => {
    const countSig = signal(5);
    const mock = createSignalStoreMock(exampleStore, {
      overrideSelectors: { count: countSig },
      providers: [INJECTED_STATE],
    });
    expect(mock.count()).toBe(5);
    countSig.set(6);
    expect(mock.count()).toBe(6);
  });
});

function createSignalStore(preventOnInitThrow = false) {
  return signalStore(
    { providedIn: 'root' },
    withRootGuard(),
    withOptionalHooks(() => ({
      onInit: () => {
        inject(TestService); // ensure TestService is injected to test DI in methods
        if (!preventOnInitThrow) {
          throw new Error('Should not be called in tests');
        }
      },
    })),
    withState({
      count: 1,
      status: 'idle' as 'idle' | 'loading' | 'ready',
      nested: { value: 42 },
    }),
    withComputed((store) => ({
      double: computed(() => store.count() * 2),
      statusLength: computed(() => store.status().length),
    })),
    withMethods((store, testService = inject(TestService)) => ({
      setStatus: (s: 'idle' | 'loading' | 'ready') => {}, // irrelevant since it will be mocked,
      increment: () => {
        testService.increment();
      }, // irrelevant since it will be mocked,
    })),
    withProps((store, testService = inject(TestService)) => ({
      anObservable: of(1, 2, 3),
      aDependency: testService,
    })),
    withSignalStoreFeature(),
    withEntityManagerStoreFeature(),
  );
}

function withSignalStoreFeature() {
  return signalStoreFeature(
    withState(() => inject(INJECTED_STATE)),
    withComputed(({ featureString, featureNumber }) => ({
      isFeatureStringEmpty: computed(() => featureString().length === 0),
      isFeatureNumberPositive: computed(() => featureNumber() > 0),
    })),
    withMethods(() => ({
      setFeatureString: (v: string) => {}, // irrelevant since it will be mocked,
      incrementFeatureNumber: () => {}, // irrelevant since it will be mocked,
    })),
  );
}

function withEntityManagerStoreFeature() {
  return signalStoreFeature(
    withEntities<{
      id: number;
      text: string;
      completed: boolean;
    }>(),
    withMethods(() => ({
      addEntity: (id: number, name: string) => {}, // irrelevant since it will be mocked,
      removeEntity: (id: number) => {}, // irrelevant since it will be mocked,
    })),
  );
}
