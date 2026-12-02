import { initializeFeatureCore } from './core.js';
import { initializeAbilities } from './abilities.js';
import { initializeTrackEvents } from './track-events.js';
import { initializeGhost } from './ghost.js';
import { initializeFinish } from './finish.js';
import { initializeFeatureIntegration } from './integration.js';

export function initializeFeatures(runtime) {
  runtime.Extras = {};
  initializeFeatureCore(runtime);
  initializeAbilities(runtime);
  initializeTrackEvents(runtime);
  initializeGhost(runtime);
  initializeFinish(runtime);
  initializeFeatureIntegration(runtime);
}
