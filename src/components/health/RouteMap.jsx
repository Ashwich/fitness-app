import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors } from '../../theme/opengym';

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
 * live    keep the current position in view (until the person drags the map)
 */
const html = (center, live) => `<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" rel="stylesheet">
<script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
<style>
html,body,#m{margin:0;padding:0;height:100%;width:100%;background:#EEF0EA}
.maplibregl-ctrl-attrib,.maplibregl-ctrl-logo{display:none!important}
.dot{width:16px;height:16px;border-radius:8px;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.now{background:${ROUTE_GREEN}}
.start{background:#111;width:12px;height:12px}
.me{position:relative;width:18px;height:18px;border-radius:9px;background:#2563EB;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.4)}
.me:after{content:'';position:absolute;left:-12px;top:-12px;width:36px;height:36px;border-radius:18px;background:rgba(37,99,235,.25);animation:p 2s ease-out infinite}
@keyframes p{0%{transform:scale(.5);opacity:1}100%{transform:scale(1.6);opacity:0}}
</style></head><body><div id="m"></div>
<script>
var follow = ${live ? 'true' : 'false'};
var map = new maplibregl.Map({
  container: 'm',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: [${center[1]}, ${center[0]}],
  zoom: ${center[0] ? 15.5 : 2},
  attributionControl: false,
  pitchWithRotate: false,
  dragRotate: false
});
var ready = false, pending = null, nowMarker = null, startMarker = null;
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
  if (pending) setRoute(pending);
});
map.on('dragstart', function () { follow = false; });
function setRoute(segs) {
  if (!ready) { pending = segs; return; }
  var lines = segs.filter(function (s) { return s.length > 1; })
    .map(function (s) { return s.map(function (p) { return [p[1], p[0]]; }); });
  map.getSource('route').setData({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: lines }, properties: {} });
  var all = [].concat.apply([], segs);
  if (!all.length) return;
  var first = all[0], last = all[all.length - 1];
  if (!startMarker) startMarker = new maplibregl.Marker({ element: el('start') }).setLngLat([first[1], first[0]]).addTo(map);
  else startMarker.setLngLat([first[1], first[0]]);
  if (!nowMarker) nowMarker = new maplibregl.Marker({ element: el('now') }).addTo(map);
  nowMarker.setLngLat([last[1], last[0]]);
  if (${live ? 'true' : 'false'}) {
    if (follow) map.easeTo({ center: [last[1], last[0]], zoom: Math.max(map.getZoom(), 15), duration: 600 });
  } else if (all.length > 1) {
    var b = new maplibregl.LngLatBounds([first[1], first[0]], [first[1], first[0]]);
    all.forEach(function (p) { b.extend([p[1], p[0]]); });
    map.fitBounds(b, { padding: 36, duration: 0, maxZoom: 17 });
  } else {
    map.jumpTo({ center: [last[1], last[0]], zoom: 16 });
  }
}
var meMarker = null, meCentred = false;
function setMe(lat, lng) {
  if (!ready) { map.once('load', function () { setMe(lat, lng); }); return; }
  if (!meMarker) { var d = document.createElement('div'); d.className = 'me'; meMarker = new maplibregl.Marker({ element: d }).addTo(map); }
  meMarker.setLngLat([lng, lat]);
  if (!meCentred) { meCentred = true; map.jumpTo({ center: [lng, lat], zoom: 16 }); }
  else if (follow) map.easeTo({ center: [lng, lat], duration: 600 });
}
function recenter() { follow = true; if (nowMarker) map.easeTo({ center: nowMarker.getLngLat(), zoom: 16 }); }
</script></body></html>`;

export default function RouteMap({ route, center, me, live = false, height = 260, style, onTouching }) {
  const ref = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const first = (route || []).flat()[0];
  // Built once; later route updates are sent in, so the map doesn't reload.
  const source = useMemo(
    () => ({ html: html(first || center || [0, 0], live), baseUrl: 'https://tiles.openfreemap.org/' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [Boolean(first || center), live],
  );

  useEffect(() => {
    if (!loaded || !ref.current) return;
    const segs = (route || []).map((s) => s.map((p) => [p[0], p[1]]));
    ref.current.injectJavaScript(`setRoute(${JSON.stringify(segs)}); true;`);
  }, [route, loaded]);

  // "You are here" dot (before a walk / run starts).
  const meKey = me ? `${me[0].toFixed(6)},${me[1].toFixed(6)}` : '';
  useEffect(() => {
    if (!loaded || !ref.current || !me) return;
    ref.current.injectJavaScript(`setMe(${me[0]}, ${me[1]}); true;`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meKey, loaded]);

  if (!WebView) {
    return <View style={[styles.box, { height }, style]} />;
  }
  // Tell the screen a finger is on the map, so the page doesn't scroll instead of the map
  // panning (the page's scroll would otherwise take the drag).
  const touch = onTouching
    ? {
        onTouchStart: () => onTouching(true),
        onTouchEnd: () => onTouching(false),
        onTouchCancel: () => onTouching(false),
      }
    : {};
  return (
    <View style={[styles.box, { height }, style]} {...touch}>
      <WebView
        ref={ref}
        source={source}
        originWhitelist={['*']}
        onLoadStart={() => setLoaded(false)}
        onLoadEnd={() => setLoaded(true)}
        javaScriptEnabled
        scrollEnabled={false}
        style={{ backgroundColor: 'transparent' }}
        androidLayerType="hardware"
        nestedScrollEnabled
        bounces={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
      />
      {!loaded ? (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.label2} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 20, overflow: 'hidden', backgroundColor: '#EEF0EA' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});
