Test-mocks secondary entry — re-exports the signal-store mock.

Import with:

```ts
import { createSignalStoreMock } from 'ngx-signals-plus/test-mocks/';
```

By default, the mock initializes the SignalStore, inherits its state, methods,
and plain properties (including properties supplied by `withProps`), and
supports `overrideSelectors`, `overrideMethods`, and `overrideProperties`.

Set `withoutInitialValues: true` to skip the store constructor and feature
factories, including `withProps` and their injected dependencies. Explicit
overrides are still applied; any other accessed member is lazily auto-mocked as
a method. Since properties cannot be distinguished from methods without running
the constructor, this also applies to unoverridden properties, so provide every
property your test uses via `overrideProperties`.
Symbols and well-known probe keys (e.g. `then`, `toJSON`,
`asymmetricMatch`) are not auto-mocked, so the mock is not mistaken for a promise
or a matcher.

```ts
import { signalStore, withProps } from '@ngrx/signals';

const MyStore = signalStore(
  withProps(() => ({ label: 'real label', title: 'real title' })),
);

const store = createSignalStoreMock(MyStore, {
  withoutInitialValues: true,
  overrideProperties: { label: 'test label' },
});

store.label; // 'test label'
store.title; // an auto-generated method mock, as it was not overridden
```

Use `unknownMembers` to change how unoverridden members behave in this mode:
`'mock'` (default) auto-mocks them as described above, `'undefined'` leaves them
`undefined`, and `'throw'` throws an error naming the missing member, which
helps spot members a test forgot to override.

```ts
const strictStore = createSignalStoreMock(MyStore, {
  withoutInitialValues: true,
  unknownMembers: 'throw',
  overrideProperties: { label: 'test label' },
});

strictStore.title; // throws: "title" was accessed but not overridden
```

To set `unknownMembers` or `methodMockFactory` for the whole test project, call
`configureSignalStoreMock` once in a test setup file. Options passed to
`createSignalStoreMock` take precedence, and `resetSignalStoreMockConfig`
removes the defaults.

```ts
configureSignalStoreMock({ unknownMembers: 'throw' });
```
