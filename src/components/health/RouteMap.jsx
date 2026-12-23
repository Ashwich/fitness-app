import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { colors } from '../../theme/opengym';
import { Icon, Txt } from '../ui';
import { lastHere } from '../../services/routeTracker';

let WebView = null;
try {
  WebView = require('react-native-webview').WebView;
} catch {
  WebView = null;
}

export const ROUTE_GREEN = '#16A34A';

/**
 * Street map of the person's city with their walk / run drawn in green (like Strava).
 * MapLibre with OpenFreeMap street tiles: free, no API key, OpenStreetMap data.
 *
 * route   segments of [lat, lng(, t)] — a new segment after each pause
 * center  [lat, lng] to show before the route has any points
 * me      [lat, lng] live "you are here" dot (before a walk / run starts)
 * live    keep the current position in view (until the person drags the map)
 * stops   rests along the route ({ lat, lng }), shown as orange dots
 *
 * The page is built once and never reloaded; everything after that is sent in. The page
 * posts "ready" once MapLibre has loaded, and only then is the route / dot sent, so nothing
 * is lost to a page that isn't ready yet. Put the map in a screen that doesn't scroll so
 * drags pan the map instead of the page.
 *
 * It opens on the last place the phone was seen (the person's own city), not on all of
 * India, and zooms with two fingers, a double tap or the + / − buttons, like Google Maps.
 * Following the walk never changes the zoom the person picked.
 */
const html = (live, start) => `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" rel="stylesheet">
<script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
<style>
html,body,#m{margin:0;padding:0;height:100%;width:100%;background:#EEF0EA;touch-action:none;overscroll-behavior:none}
.maplibregl-ctrl-attrib,.maplibregl-ctrl-logo{display:none!important}
.dot{width:16px;height:16px;border-radius:8px;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.now{background:${ROUTE_GREEN}}
.start{background:#111;width:12px;height:12px}
.rest{background:#F59E0B;width:12px;height:12px}
.me{position:relative;width:18px;height:18px;border-radius:9px;background:#2563EB;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.4)}
.me:after{content:'';position:absolute;left:-12px;top:-12px;width:36px;height:36px;border-radius:18px;background:rgba(37,99,235,.25);animation:p 2s ease-out infinite}
@keyframes p{0%{transform:scale(.5);opacity:1}100%{transform:scale(1.6);opacity:0}}
</style></head><body><div id="m"></div>
<script>
var LIVE = ${live ? 'true' : 'false'};
var START = ${start ? `[${start[1]}, ${start[0]}]` : 'null'};
var follow = LIVE;
var touching = false;
function post(m){ try { window.ReactNativeWebView.postMessage(m); } catch (e) {} }
var map = new maplibregl.Map({
  container: 'm',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: START || [78.9, 22.5],
  zoom: START ? 14.5 : 3.6,
  attributionControl: false,
  pitchWithRotate: false,
  dragRotate: false,
  touchPitch: false
});
map.touchZoomRotate.disableRotation();
// While a finger is on the map, never move it from code (it would fight a pinch).
document.addEventListener('touchstart', function () { touching = true; }, { passive: true });
document.addEventListener('touchend', function (e) { if (!e.touches || !e.touches.length) touching = false; }, { passive: true });
document.addEventListener('touchcancel', function () { touching = false; }, { passive: true });
var ready = false, nowMarker = null, startMarker = null, meMarker = null, placed = false, lastBounds = null;
function el(cls){ var d=document.createElement('div'); d.className='dot '+cls; return d; }
map.on('load', function () {
  map.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'route-casing', type: 'line', source: 'route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 9 } });
  map.addLayer({ id: 'route-line', type: 'line', source: 'route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '${ROUTE_GREEN}', 'line-width': 5.5 } });
  ready = true;
  post('ready');
});
map.on('dragstart', function () { follow = false; post('moved'); });
function zoomBy(d) { map.easeTo({ zoom: map.getZoom() + d, duration: 250 }); }
function setCenter(lat, lng) {
  if (placed) return;
  placed = true;
  map.jumpTo({ center: [lng, lat], zoom: 15.5 });
}
function fit(animate) {
  if (!lastBounds) return false;
  map.fitBounds(lastBounds, { padding: 44, duration: animate ? 500 : 0, maxZoom: 17 });
  return true;
}
function setRoute(segs) {
  var lines = segs.filter(function (s) { return s.length > 1; })
    .map(function (s) { return s.map(function (p) { return [p[1], p[0]]; }); });
  map.getSource('route').setData({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: lines }, properties: {} });
  var all = [].concat.apply([], segs);
  if (!all.length) return;
  var first = all[0], last = all[all.length - 1];
  // A marker needs its position before addTo (MapLibre 4 throws otherwise, which used to
  // stop the rest of this function: no centring, no following).
  if (!startMarker) startMarker = new maplibregl.Marker({ element: el('start') }).setLngLat([first[1], first[0]]).addTo(map);
  else startMarker.setLngLat([first[1], first[0]]);
  if (!nowMarker) nowMarker = new maplibregl.Marker({ element: el('now') }).setLngLat([last[1], last[0]]).addTo(map);
  else nowMarker.setLngLat([last[1], last[0]]);
  var b = new maplibregl.LngLatBounds([first[1], first[0]], [first[1], first[0]]);
  all.forEach(function (p) { b.extend([p[1], p[0]]); });
  lastBounds = b;
  if (LIVE) {
    if (!placed) map.jumpTo({ center: [last[1], last[0]], zoom: 16 });
    else if (follow && !touching) map.easeTo({ center: [last[1], last[0]], duration: 600 });
    placed = true;
  } else if (!placed) {
    placed = true;
    if (all.length > 1) fit(false); else map.jumpTo({ center: [last[1], last[0]], zoom: 16 });
  }
}
function setMe(lat, lng) {
  if (!meMarker) { var d = document.createElement('div'); d.className = 'me'; meMarker = new maplibregl.Marker({ element: d }).setLngLat([lng, lat]).addTo(map); }
  else meMarker.setLngLat([lng, lat]);
  if (!placed) { placed = true; map.jumpTo({ center: [lng, lat], zoom: 16 }); }
  else if (follow && !touching) map.easeTo({ center: [lng, lat], duration: 600 });
}
var restMarkers = [];
function setStops(list) {
  restMarkers.forEach(function (m) { m.remove(); });
  restMarkers = (list || []).map(function (s) {
    return new maplibregl.Marker({ element: el('rest') }).setLngLat([s[1], s[0]]).addTo(map);
  });
}
function recenter() {
  follow = LIVE;
  if (LIVE) {
    var at = nowMarker || meMarker;
    if (at) map.easeTo({ center: at.getLngLat(), zoom: Math.max(map.getZoom(), 15), duration: 500 });
  } else if (!fit(true) && meMarker) {
    map.easeTo({ center: meMarker.getLngLat(), zoom: 16, duration: 500 });
  }
}
</script></body></html>`;

export default function RouteMap({ route, center, me, stops, live = false, height = 260, style }) {
  const ref = useRef(null);
  // Bumped each time the page reports MapLibre is ready (also after a reload).
  const [ready, setReady] = useState(0);
  const [moved, setMoved] = useState(false);
  // Where to open: the last known spot (their city), looked up once before the page is built.
  const [start, setStart] = useState(undefined);
  useEffect(() => {
    let on = true;
    lastHere()
      .then((p) => on && setStart(p || null))
      .catch(() => on && setStart(null));
    return () => {
      on = false;
    };
  }, []);
  const opening = start === undefined ? undefined : (route || []).flat()[0] || me || center || start;
  const source = useMemo(
    () => (opening === undefined ? null : { html: html(live, opening), baseUrl: 'https://tiles.openfreemap.org/' }),
    // Built once: later positions are sent in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live, opening === undefined],
  );

  const run = (js) => ready && ref.current?.injectJavaScript(`try{${js}}catch(e){} true;`);

  const centerKey = center ? `${center[0]},${center[1]}` : '';
  useEffect(() => {
    if (center) run(`setCenter(${center[0]}, ${center[1]});`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, centerKey]);

  useEffect(() => {
    const segs = (route || []).map((s) => s.map((p) => [p[0], p[1]]));
    run(`setRoute(${JSON.stringify(segs)});`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, route]);

  const stopsKey = (stops || []).map((x) => `${x.lat},${x.lng}`).join('|');
  useEffect(() => {
    const list = (stops || []).filter((x) => Number.isFinite(x?.lat)).map((x) => [x.lat, x.lng]);
    run(`setStops(${JSON.stringify(list)});`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, stopsKey]);

  const meKey = me ? `${me[0].toFixed(6)},${me[1].toFixed(6)}` : '';
  useEffect(() => {
    if (me) run(`setMe(${me[0]}, ${me[1]});`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, meKey]);

  if (!WebView || !source) {
    return (
      <View style={[styles.box, height != null && { height }, style]}>
        <View style={styles.loading} pointerEvents="none">
          {WebView ? <ActivityIndicator color={colors.label2} /> : null}
        </View>
      </View>
    );
  }
  const hasSomething = Boolean(me || (route || []).some((s) => s.length));
  return (
    <View style={[styles.box, height != null && { height }, style]}>
      <WebView
        ref={ref}
        source={source}
        originWhitelist={['*']}
        onMessage={(e) => {
          const m = e.nativeEvent.data;
          if (m === 'ready') {
            setMoved(false);
            setReady((n) => n + 1);
          } else if (m === 'moved') setMoved(true);
        }}
        javaScriptEnabled
        scrollEnabled={false}
        style={{ backgroundColor: 'transparent' }}
        androidLayerType="hardware"
        nestedScrollEnabled
        bounces={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
      />
      {!ready ? (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.label2} />
        </View>
      ) : null}
      {ready ? (
        <View style={styles.zoom}>
          <Pressable
            onPress={() => run('zoomBy(1);')}
            style={({ pressed }) => [styles.zoomBtn, pressed && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
            hitSlop={4}
          >
            <Txt style={styles.zoomText}>+</Txt>
          </Pressable>
          <View style={styles.zoomLine} />
          <Pressable
            onPress={() => run('zoomBy(-1);')}
            style={({ pressed }) => [styles.zoomBtn, pressed && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
            hitSlop={4}
          >
            <Txt style={styles.zoomText}>−</Txt>
          </Pressable>
        </View>
      ) : null}
      {ready && hasSomething && moved ? (
        <Pressable
          onPress={() => {
            setMoved(false);
            run('recenter();');
          }}
          style={({ pressed }) => [styles.locate, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={live ? 'Back to my location' : 'Show the whole route'}
          hitSlop={8}
        >
          <Icon name={live ? 'locate' : 'expand'} size={20} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 20, overflow: 'hidden', backgroundColor: '#EEF0EA' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  zoom: {
    position: 'absolute',
    right: 12,
    top: 12,
    width: 44,
    borderRadius: 14,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  zoomBtn: { height: 44, alignItems: 'center', justifyContent: 'center' },
  zoomText: { fontSize: 24, fontWeight: '500', lineHeight: 28 },
  zoomLine: { height: StyleSheet.hairlineWidth, backgroundColor: colors.label3, marginHorizontal: 8 },
  locate: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
