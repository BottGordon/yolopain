/* Shared feature messages, progress and ability state.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeFeatureCore(runtime) {
  const features = runtime.Extras;
  features.notice = function (text, kind = 'info') {
    if (features.Finish.replaying) return;
    if (text === features.lastNotice && runtime.G.time - features.noticeAt < 1.2) return;
    features.lastNotice = text;
    features.noticeAt = runtime.G.time;
    features.post('hoverline:toast', {
      text,
      kind,
    });
  };
  features.record = function (kind, info) {
    const earned = features.P.record(kind, info);
    features.unlocks.push(...earned);
    return earned;
  };
  features.D = window.HoverlineFeatures;
  features.P = window.HoverlineProfile;
  features.post = (type, data = {}) => {
    if (window.__LAUNCH?.embeddedFM1)
      parent.postMessage(
        {
          type,
          ...data,
        },
        '*',
      );
  };
  features.lastNotice = '';
  features.noticeAt = -9;
  features.impactAttacker = null;
  features.unlocks = [];
  features.active = (v, id) => v?.ability?.active > 0 && (!id || v.pilot.id === id);
}
