import {
  DestroyRef,
  Injector,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Observable, Subject, take, takeUntil } from 'rxjs';
import { bindable } from './bindable-signal';

describe('bindable-signal.ts', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

  describe('bindable', () => {
    it('should update the bindable signal if the updater observable has been emitted', () => {
      const newValue = 'newValue';
      const updaterSource = new BehaviorSubject(newValue);
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue'),
      );

      bindableSignal.bindTo(updaterSource);

      expect(bindableSignal()).toBe(newValue);

      const anotherValue = 'anotherValue';
      updaterSource.next(anotherValue);

      expect(bindableSignal()).toBe(anotherValue);
    });

    it('should update the bindable signal if the updater signal has been emitted', () => {
      const newValue = 'newValue';
      const updaterSignal = signal(newValue);
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue'),
      );

      bindableSignal.bindTo(updaterSignal);
      TestBed.tick();

      expect(bindableSignal()).toBe(newValue);

      const anotherValue = 'anotherValue';
      updaterSignal.set(anotherValue);
      TestBed.tick();

      expect(bindableSignal()).toBe(anotherValue);
    });

    it('should require injection context if injector or destroyRef is not provided and manualCleanup is false', () => {
      expect(() => bindable('initialValue')).toThrow();
    });

    it('should not require injection context if injector is provided', () => {
      const injector = TestBed.inject(Injector);
      const bindableSignal = bindable('initialValue', { injector });

      expect(bindableSignal()).toBeTruthy();
    });

    it('should not require injection context if destroyRef is provided', () => {
      const destroyRef = TestBed.inject(DestroyRef);
      const bindableSignal = bindable('initialValue', { destroyRef });

      expect(bindableSignal()).toBeTruthy();
    });

    it('should not require injection context if manualCleanup is true', () => {
      const bindableSignal = bindable('initialValue', { manualCleanup: true });

      expect(bindableSignal()).toBeTruthy();
    });

    it('should throw if manualCleanup is true and injector is provided', () => {
      const injector = TestBed.inject(Injector);

      expect(() =>
        bindable('initialValue', { manualCleanup: true, injector }),
      ).toThrow();
    });

    it('should throw if manualCleanup is true and destroyRef is provided', () => {
      const destroyRef = TestBed.inject(DestroyRef);

      expect(() =>
        bindable('initialValue', { manualCleanup: true, destroyRef }),
      ).toThrow();
    });

    it('bindTo should throw if manualCleanup is true and it is binding to a signal', () => {
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue', { manualCleanup: true }),
      );

      expect(() => bindableSignal.bindTo(signal('newValue'))).toThrow();
    });

    it('bindTo should throw if destroyRef provided and it is binding to a signal', () => {
      const destroyRef = TestBed.inject(DestroyRef);
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue', { destroyRef }),
      );

      expect(() => bindableSignal.bindTo(signal('newValue'))).toThrow();
    });

    it('bindTo should not throw if injector was provided, it is binding to a signal and the bindable signal was created outside of injection context', () => {
      const newValue = 'newValue';
      const injector = TestBed.inject(Injector);
      const bindableSignal = bindable('initialValue', { injector });

      bindableSignal.bindTo(signal(newValue));
      TestBed.tick();

      expect(bindableSignal()).toBe(newValue);
    });

    it('should stop updating the bindable signal from an observable if the DestroyRef onDestroy callback was called', () => {
      const destroyRef = TestBed.inject(DestroyRef);
      const onDestroyHooks: (() => void)[] = [];
      collectMockDestroyRefCallbacks(destroyRef, onDestroyHooks);
      const newValue = 'newValue';
      const updaterSource = new BehaviorSubject(newValue);
      const bindableSignal = bindable('initialValue', { destroyRef });

      bindableSignal.bindTo(updaterSource);

      expect(bindableSignal()).toBe(newValue);

      onDestroyHooks.forEach((destroy) => destroy());
      const anotherValue = 'anotherValue';
      updaterSource.next(anotherValue);

      expect(bindableSignal()).toBe(newValue);
    });

    it('should stop updating the bindable signal from an observable if the injected DestroyRef onDestroy callback was called', () => {
      const injector = TestBed.inject(Injector);
      const destroyRef = TestBed.inject(DestroyRef);
      spyOn(injector, 'get').and.returnValue(destroyRef);
      const onDestroyHooks: (() => void)[] = [];
      collectMockDestroyRefCallbacks(destroyRef, onDestroyHooks);
      const newValue = 'newValue';
      const updaterSource = new BehaviorSubject(newValue);
      const bindableSignal = bindable('initialValue', { injector });

      bindableSignal.bindTo(updaterSource);

      expect(bindableSignal()).toBe(newValue);

      onDestroyHooks.forEach((destroy) => destroy());
      const anotherValue = 'anotherValue';
      updaterSource.next(anotherValue);

      expect(bindableSignal()).toBe(newValue);
    });

    it('should stop updating the bindable signal from an observable if the observable was terminated', () => {
      const newValue = 'newValue';
      const updaterSource = new BehaviorSubject(newValue);
      const bindableSignal = bindable('initialValue', { manualCleanup: true });

      bindableSignal.bindTo(updaterSource.pipe(take(1)));

      expect(bindableSignal()).toBe(newValue);

      const anotherValue = 'anotherValue';
      updaterSource.next(anotherValue);

      expect(bindableSignal()).toBe(newValue);
    });

    it('should release a synchronously completed observable and allow rebinding', () => {
      const teardown = jasmine.createSpy('teardown');
      const bindableSignal = bindable('initialValue', { manualCleanup: true });
      const completedSource = new Observable<string>((subscriber) => {
        subscriber.next('completedValue');
        subscriber.complete();
        return teardown;
      });

      bindableSignal.bindTo(completedSource);

      expect(bindableSignal()).toBe('completedValue');
      expect(teardown).toHaveBeenCalledTimes(1);

      const nextSource = new BehaviorSubject('nextValue');
      expect(() => bindableSignal.bindTo(nextSource)).not.toThrow();
      expect(bindableSignal()).toBe('nextValue');
      bindableSignal.unbind();
    });

    it('should unsubscribe if unbind() is called before subscribe() returns', () => {
      const teardown = jasmine.createSpy('teardown');
      const bindableSignal = bindable('initialValue', { manualCleanup: true });
      const source = new Observable<string>(() => {
        bindableSignal.unbind();
        return teardown;
      });

      bindableSignal.bindTo(source);

      expect(teardown).toHaveBeenCalledTimes(1);

      const nextSource = new BehaviorSubject('nextValue');
      bindableSignal.bindTo(nextSource);
      expect(bindableSignal()).toBe('nextValue');
      bindableSignal.unbind();
    });

    it('should keep a reentrant binding when an earlier subscribe() returns afterward', () => {
      const oldTeardown = jasmine.createSpy('oldTeardown');
      const newTeardown = jasmine.createSpy('newTeardown');
      const bindableSignal = bindable('initialValue', { manualCleanup: true });
      const newSource = new Observable<string>((subscriber) => {
        subscriber.next('newValue');
        return newTeardown;
      });
      const oldSource = new Observable<string>(() => {
        bindableSignal.unbind();
        bindableSignal.bindTo(newSource);
        return oldTeardown;
      });

      bindableSignal.bindTo(oldSource);

      expect(bindableSignal()).toBe('newValue');
      expect(oldTeardown).toHaveBeenCalledTimes(1);
      expect(newTeardown).not.toHaveBeenCalled();

      bindableSignal.unbind();
      expect(newTeardown).toHaveBeenCalledTimes(1);
    });

    it('should stop updating the bindable signal from a signal if the injected DestroyRef onDestroy callback was called', () => {
      const injector = TestBed.inject(Injector);
      const destroyRef = TestBed.inject(DestroyRef);
      const onDestroyHooks: (() => void)[] = [];
      collectMockDestroyRefCallbacks(destroyRef, onDestroyHooks);
      const newValue = 'newValue';
      const upadterSignal = signal(newValue);
      const bindableSignal = bindable('initialValue', { injector });

      bindableSignal.bindTo(upadterSignal);
      TestBed.tick();

      expect(bindableSignal()).toBe(newValue);

      onDestroyHooks.forEach((destroy) => destroy());
      const anotherValue = 'anotherValue';
      upadterSignal.set(anotherValue);
      TestBed.tick();

      expect(bindableSignal()).toBe(newValue);
    });

    it('should stop updating the bindable signal from an observable if unbind() was called', () => {
      const newValue = 'newValue';
      const updaterSource = new BehaviorSubject(newValue);
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue'),
      );

      bindableSignal.bindTo(updaterSource);

      expect(bindableSignal()).toBe(newValue);

      bindableSignal.unbind();
      const anotherValue = 'anotherValue';
      updaterSource.next(anotherValue);

      expect(bindableSignal()).toBe(newValue);
    });

    it('should stop updating the bindable signal from a signal if unbind() was called', () => {
      const newValue = 'newValue';
      const upadterSignal = signal(newValue);
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue'),
      );

      bindableSignal.bindTo(upadterSignal);
      TestBed.tick();

      expect(bindableSignal()).toBe(newValue);

      bindableSignal.unbind();
      const anotherValue = 'anotherValue';
      upadterSignal.set(anotherValue);
      TestBed.tick();

      expect(bindableSignal()).toBe(newValue);
    });

    it('should only update from the latest bound observable', () => {
      const newValue = 'newValue';
      const updaterSource = new BehaviorSubject(newValue);
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue'),
      );

      bindableSignal.bindTo(updaterSource);

      expect(bindableSignal()).toBe(newValue);

      bindableSignal.unbind();
      const anotherValue = 'anotherValue';
      const newAnotherValue = 'newAnotherValue';
      const newUpdaterSource = new BehaviorSubject(newAnotherValue);
      bindableSignal.bindTo(newUpdaterSource);

      expect(bindableSignal()).toBe(newAnotherValue);

      updaterSource.next(anotherValue);

      expect(bindableSignal()).toBe(newAnotherValue);

      const latestValue = 'latestValue';
      newUpdaterSource.next(latestValue);

      expect(bindableSignal()).toBe(latestValue);
    });

    it('should only update from the latest bound signal', () => {
      const newValue = 'newValue';
      const updaterSignal = signal(newValue);
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue'),
      );

      bindableSignal.bindTo(updaterSignal);
      TestBed.tick();

      expect(bindableSignal()).toBe(newValue);

      bindableSignal.unbind();
      const anotherValue = 'anotherValue';
      const newAnotherValue = 'newAnotherValue';
      const newUpdaterSignal = signal(newAnotherValue);
      bindableSignal.bindTo(newUpdaterSignal);
      TestBed.tick();

      expect(bindableSignal()).toBe(newAnotherValue);

      updaterSignal.set(anotherValue);
      TestBed.tick();

      expect(bindableSignal()).toBe(newAnotherValue);

      const latestValue = 'latestValue';
      newUpdaterSignal.set(latestValue);
      TestBed.tick();

      expect(bindableSignal()).toBe(latestValue);
    });

    it('should be able to bind to a signal after it was unbound from an observable', () => {
      const newValue = 'newValue';
      const updaterSource = new BehaviorSubject(newValue);
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue'),
      );

      bindableSignal.bindTo(updaterSource);

      expect(bindableSignal()).toBe(newValue);

      bindableSignal.unbind();
      const anotherValue = 'anotherValue';
      const newAnotherValue = 'newAnotherValue';
      const newUpdaterSignal = signal(newAnotherValue);
      bindableSignal.bindTo(newUpdaterSignal);
      TestBed.tick();

      expect(bindableSignal()).toBe(newAnotherValue);

      updaterSource.next(anotherValue);
      TestBed.tick();

      expect(bindableSignal()).toBe(newAnotherValue);
    });

    it('should be able to bind to an observable after it was unbound from a signal', () => {
      const newValue = 'newValue';
      const updaterSignal = signal(newValue);
      const bindableSignal = TestBed.runInInjectionContext(() =>
        bindable('initialValue'),
      );

      bindableSignal.bindTo(updaterSignal);
      TestBed.tick();

      expect(bindableSignal()).toBe(newValue);

      bindableSignal.unbind();
      const anotherValue = 'anotherValue';
      const newAnotherValue = 'newAnotherValue';
      const newUpdaterSource = new BehaviorSubject(newAnotherValue);
      bindableSignal.bindTo(newUpdaterSource);

      expect(bindableSignal()).toBe(newAnotherValue);

      updaterSignal.set(anotherValue);

      expect(bindableSignal()).toBe(newAnotherValue);
    });

    it('should not throw if unbind() was called on a terminated observable source', () => {
      const newValue = 'newValue';
      const updaterSource = new BehaviorSubject(newValue);
      const destroySource = new Subject<void>();
      const bindableSignal = bindable('initialValue', { manualCleanup: true });

      bindableSignal.bindTo(updaterSource.pipe(takeUntil(destroySource)));

      expect(bindableSignal()).toBe(newValue);

      destroySource.next();

      bindableSignal.unbind();

      expect(bindableSignal).toBeTruthy();
    });

    it('should not throw if the source observable termination was called after unbind()', () => {
      const newValue = 'newValue';
      const updaterSource = new BehaviorSubject(newValue);
      const destroySource = new Subject<void>();
      const bindableSignal = bindable('initialValue', { manualCleanup: true });

      bindableSignal.bindTo(updaterSource.pipe(takeUntil(destroySource)));

      expect(bindableSignal()).toBe(newValue);

      bindableSignal.unbind();

      destroySource.next();

      expect(bindableSignal).toBeTruthy();
    });
  });
});

function collectMockDestroyRefCallbacks(
  mockDestroyRef: DestroyRef,
  onDestroyHooks: (() => void)[],
) {
  spyOn(mockDestroyRef, 'onDestroy').and.callFake((fn) => {
    onDestroyHooks.push(fn);
    return () => fn;
  });
}
