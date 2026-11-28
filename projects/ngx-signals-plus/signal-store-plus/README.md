Signal Store Plus secondary entry.

Import with:

import { withRootGuard } from 'ngx-signals-plus/signal-store-plus/';
import { withOptionalHooks } from 'ngx-signals-plus/signal-store-plus/';

For testing SignalStores, the separate
[test-mocks entry point](../test-mocks/README.md) provides
`createSignalStoreMock`, including its `withoutInitialValues` and override
options.
