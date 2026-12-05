/**
 * Hand-kept event-description manifest for @rozie-ui/maplibre.
 *
 * The emitted event names are derived structurally from the source via
 * `ir.emits`, but their human-readable descriptions have no first-class
 * `<emits>` IR source — so the prose lives here and renders into each leaf
 * README's Events table.
 *
 * KEYS MUST stay in lockstep with `ir.emits`: codegen.mjs asserts every emitted
 * event name has an entry here and throws if one is missing (and renderReadme
 * throws too, so a README can never ship a blank description).
 *
 * Payload conventions:
 *   - "engine event" = the MapLibre event object, handed through as-is.
 *   - the six pointer events carry `{ lngLat, point, features, originalEvent }`
 *     so the engine event's circular `target: Map` is never handed out. The four
 *     MAP-level ones (mapClick / mapDblclick / mapContextmenu / mapMousemove)
 *     fill `features` by hit-testing `interactiveLayerIds`; the layer-scoped
 *     mapMouseenter / mapMouseleave carry the engine's own `e.features`.
 */
export const eventManifest = {
  error:
    'The map hit an error. Either the engine `ErrorEvent` (tile or style load failure, ...), or `{ type: "error", error, sourceId }` / `{ type: "error", error, layerId }` when the wrapper\'s own `sources` / `layers` reconcile caught a malformed spec — the rest of the reconcile still runs.',
  markerDragend:
    'A draggable marker was dropped. Payload `{ id, index, lngLat: { lng, lat } }`. Controlled usage: write the new position back into the `markers` entry, or the next reconcile restores the array value.',
  popupClose:
    'A popup was closed by the user (its X button or `closeOnClick`). Payload `{ id, index }`. The entry stays in `popups`, closed; remove it to keep it closed (re-supplying the array reopens it). Never fires for removals the wrapper makes itself.',
  mapMouseenter:
    'The pointer entered a feature of an `interactiveLayerIds` layer. Payload `{ lngLat, point, features, originalEvent }` with the engine\'s own `features`.',
  mapMouseleave:
    'The pointer left a feature of an `interactiveLayerIds` layer. Payload `{ lngLat, point, features, originalEvent }`.',
  load:
    'The map\'s style and initial resources finished loading. Payload: the engine event.',
  idle:
    'The map settled: no pending transitions, all tiles loaded. Payload: the engine event.',
  move:
    'The camera is moving; fires continuously during a pan / zoom / rotate / pitch. Payload: the engine event. (The continuous `zoom` and `pitch` events are not emitted: they would collide with the `zoom` / `pitch` models. Use the models, `zoomend` or `pitchend`.)',
  rotate:
    'The bearing is changing; fires continuously during a rotation. Payload: the engine event.',
  mapDragstart:
    'A drag-pan started (engine `dragstart`, `map`-prefixed so it cannot collide with the native HTML5 `dragstart` bubbling out of draggable marker content). Payload: the engine event.',
  mapDrag:
    'The map is being drag-panned (engine `drag`, `map`-prefixed like `mapDragstart`). Fires continuously. Payload: the engine event.',
  mapDragend:
    'A drag-pan ended (engine `dragend`, `map`-prefixed like `mapDragstart`). Payload: the engine event.',
  mapClick:
    'The map was clicked. Payload `{ lngLat, point, features, originalEvent }`; `features` is filled by hit-testing the `interactiveLayerIds` layers under the pointer (`[]` when none are set).',
  mapDblclick:
    'The map was double-clicked. Payload `{ lngLat, point, features, originalEvent }`; `features` filled from `interactiveLayerIds` like `mapClick`.',
  mapContextmenu:
    'The map was right-clicked. Payload `{ lngLat, point, features, originalEvent }`; `features` filled from `interactiveLayerIds` like `mapClick`.',
  mapMousemove:
    'The pointer moved over the map. Payload `{ lngLat, point, features, originalEvent }`; `features` filled from `interactiveLayerIds` like `mapClick`.',
  styledata:
    'The map\'s style data loaded or changed. Payload: the engine event.',
  sourcedata:
    'One of the map\'s sources loaded or changed. Payload: the engine event.',
  moveend:
    'A camera move ended. Payload: the engine event. Also drives the two-way `center` / `zoom` models (echo-guarded).',
  zoomend:
    'A zoom change ended. Payload: the engine event. Drives the two-way `zoom` model.',
  rotateend:
    'A rotation ended. Payload: the engine event. Drives the two-way `bearing` model.',
  pitchend:
    'A pitch change ended. Payload: the engine event. Drives the two-way `pitch` model.',
};

export default eventManifest;
