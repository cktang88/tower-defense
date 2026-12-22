// lets a test import UI modules in Node: their stylesheets become empty modules. Import this first, then import() the UI.
import { registerHooks } from 'node:module';
registerHooks({
  resolve: (id, ctx, next) => id.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true } : next(id, ctx),
});
