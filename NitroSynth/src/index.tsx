import { registerApp } from 'nitro-ui-renderer'
import { capturePreAttachNitroBaseline } from './benchmarks/baseline'
import { App } from './App'

// Capture unmodified Nitro v1 baseline before any screen attaches NativeScript
capturePreAttachNitroBaseline()

registerApp(App)
