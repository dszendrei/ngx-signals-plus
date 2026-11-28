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
