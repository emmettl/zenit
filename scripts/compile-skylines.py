"""Compile the horizon profiles drawn at the five named places.

Usage: python3 scripts/compile-skylines.py <cache directory>

For each place this measures, from one public viewpoint, how high the terrain and
the buildings stand above the horizontal in 3,600 directions. Building outlines and
heights come from one pinned Overture Maps release; terrain heights come from the
public terrain tiles on AWS. Only the angles are kept: no source geometry, name or
identity is written to the application. Source rows stay in the cache directory.

Needs numpy, pyarrow, shapely, Pillow and requests. Not part of the build or CI.
"""
import hashlib, io, json, math, re, struct, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, pyarrow.parquet as pq, requests, shapely
from PIL import Image

RELEASE = '2026-12-16.0'
OVERTURE = 'https://overturemaps-us-west-2.s3.amazonaws.com/'
TERRAIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
ACQUIRED = '2026-12-24'
BINS = 3600
STEP = 0.02          # degrees per stored unit
RADIUS = 6371008.8
REFRACTION = 0.87    # effective curvature with standard refraction
EYE = 2.0            # metres above the ground
NEAR_TERRAIN = 1500  # nearer samples describe the viewpoint's own ground, and tile noise
NEAR_BUILDING = 250  # a single neighbouring block must not hide the city
FAR_BUILDING = 9000
STOREY = 3.3         # used only where a building has a storey count and no height

VIEWPOINTS = {
    'sydney': (-33.8595, 151.2115, 'Circular Quay'),
    'zurich': (47.3664, 8.5428, 'Quaibrücke'),
    'toronto': (43.6690, -79.3555, 'Riverdale Park'),
    'singapore': (1.2868, 103.8547, 'Merlion Park'),
    'cape-town': (-33.9040, 18.4205, 'V&A Waterfront'),
}
# The Sydney Harbour Bridge is not a building in the source. This is an authored outline from
# its published dimensions: 503 m span, 134 m crown, 89 m pylons, deck near 59 m.
BRIDGE = {'south': (-33.85420, 151.20935), 'north': (-33.85035, 151.21205), 'crown': 134, 'spring': 59, 'pylon': 89, 'deck': (52, 59), 'depth': (57, 18)}

cache = Path(sys.argv[1])
session = requests.Session()
session.mount('https://', requests.adapters.HTTPAdapter(pool_maxsize=40, max_retries=4))


def fetch(url, **options):
    response = session.get(url, timeout=60, **options)
    response.raise_for_status()
    return response


def ranged(key, start, end):
    return fetch(OVERTURE + key, headers={'Range': f'bytes={start}-{end}'}).content


class Remote(io.RawIOBase):
    """A seekable view of one remote file, so only the needed row groups are read."""
    def __init__(self, key, size): self.key, self.size, self.at = key, size, 0
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.at
    def seek(self, offset, whence=0):
        self.at = (0, self.at, self.size)[whence] + offset
        return self.at
    def readinto(self, buffer):
        count = min(len(buffer), self.size - self.at)
        if count <= 0: return 0
        data = ranged(self.key, self.at, self.at + count - 1)
        buffer[:len(data)] = data
        self.at += len(data)
        return len(data)


def download(kind):
    """Keep the row groups whose bounds touch a viewpoint."""
    folder = cache / kind
    if folder.exists() and any(folder.iterdir()): return
    folder.mkdir(parents=True, exist_ok=True)
    prefix, keys, token = f'release/{RELEASE}/theme=buildings/type={kind}/', [], None
    while True:
        text = fetch(OVERTURE, params={'list-type': '2', 'prefix': prefix, **({'continuation-token': token} if token else {})}).text
        keys += zip(re.findall('<Key>([^<]*)', text), map(int, re.findall('<Size>([0-9]*)', text)))
        more = re.search('<NextContinuationToken>([^<]*)', text)
        if not more: break
        token = more[1]

    def index(item):
        key, size = item
        tail = ranged(key, max(0, size - 262144), size - 1)
        length = struct.unpack('<I', tail[-8:-4])[0]
        if length + 8 > len(tail): tail = ranged(key, size - length - 8, size - 1)
        metadata = pq.read_metadata(io.BytesIO(b'PAR1' + tail[-(length + 8):]))
        columns = {metadata.schema.column(i).path: i for i in range(metadata.num_columns)}
        found = []
        for group in range(metadata.num_row_groups):
            row = metadata.row_group(group)
            bound = lambda name: row.column(columns[name]).statistics
            west, east = bound('bbox.xmin').min, bound('bbox.xmax').max
            south, north = bound('bbox.ymin').min, bound('bbox.ymax').max
            for place, (lat, lon, _) in VIEWPOINTS.items():
                if west < lon + .1 and east > lon - .1 and south < lat + .09 and north > lat - .09: found.append((place, key, size, group))
        return found

    def keep(hit):
        place, key, size, group = hit
        source = pq.ParquetFile(io.BufferedReader(Remote(key, size), 1 << 20), pre_buffer=False)
        wanted = [name for name in ('building_id', 'id', 'geometry', 'height', 'num_floors') if name in source.schema_arrow.names]
        pq.write_table(source.read_row_group(group, columns=wanted), folder / f'{place}-{group}-{key.split('part-')[1][:5]}.parquet')

    with ThreadPoolExecutor(32) as pool: hits = [hit for found in pool.map(index, keys) for hit in found]
    with ThreadPoolExecutor(8) as pool: list(pool.map(keep, hits))


tiles = {}


def tile(address):
    if address not in tiles:
        saved = cache / 'terrain' / ('-'.join(map(str, address)) + '.png')
        if not saved.exists():
            saved.parent.mkdir(parents=True, exist_ok=True)
            saved.write_bytes(fetch('{}/{}/{}/{}.png'.format(TERRAIN, *address)).content)
        rgb = np.asarray(Image.open(saved).convert('RGB')).astype(float)
        tiles[address] = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768


def elevation(lat, lon, zoom):
    size = 2 ** zoom * 256
    sine = np.sin(np.radians(lat))
    x = ((lon + 180) / 360 * size).astype(int)
    y = ((.5 - np.log((1 + sine) / (1 - sine)) / (4 * np.pi)) * size).astype(int)
    needed = {(zoom, int(a), int(b)) for a, b in set(zip((x // 256).ravel(), (y // 256).ravel()))}
    with ThreadPoolExecutor(24) as pool: list(pool.map(tile, needed))
    heights = np.zeros(lat.shape)
    for address in needed:
        inside = (x // 256 == address[1]) & (y // 256 == address[2])
        heights[inside] = tiles[address][y[inside] % 256, x[inside] % 256]
    return heights


def angle(height, distance): return np.degrees(np.arctan2(height - distance ** 2 * REFRACTION / 2 / RADIUS, distance))
def bearing_bin(east, north): return (np.degrees(np.arctan2(east, north)) % 360 * BINS / 360).astype(int) % BINS
def stored(profile): return np.clip(np.round(profile / STEP), 0, 65535).astype(int).tolist()


def terrain_profile(lat, lon, eye):
    bearing = np.radians(np.arange(BINS) * 360 / BINS)[:, None]
    profile = np.zeros(BINS)
    for near, far, zoom, step in ((NEAR_TERRAIN, 6000, 14, 12), (6000, 30000, 12, 30), (30000, 140000, 9, 250)):
        distance = np.arange(near, far, step)[None]
        lats = lat + np.degrees(distance * np.cos(bearing) / RADIUS)
        lons = lon + np.degrees(distance * np.sin(bearing) / RADIUS / math.cos(math.radians(lat)))
        profile = np.maximum(profile, angle(np.maximum(elevation(lats, lons, zoom), 0) - eye, distance).max(1))
    # A narrow opening removes single-sample masts and tile faults, and keeps ridges.
    window = lambda values, pick: pick(np.stack([np.roll(values, shift) for shift in range(-6, 7)]), axis=0)
    return window(window(profile, np.min), np.max)


def building_profile(place, lat, lon, eye):
    profile, used, estimated = np.zeros(BINS), 0, 0
    east, north = math.radians(1) * RADIUS * math.cos(math.radians(lat)), math.radians(1) * RADIUS
    parts = sorted((cache / 'building_part').glob(place + '-*.parquet'))
    # A building modelled in parts is drawn from its parts, never also as one block.
    divided = {i for path in parts for i in pq.read_table(path, columns=['building_id'])['building_id'].to_pylist()}
    for path in sorted((cache / 'building').glob(place + '-*.parquet')) + parts:
        table = pq.read_table(path, columns=['id', 'geometry', 'height', 'num_floors'])
        whole = np.array([i not in divided for i in table['id'].to_pylist()])
        shapes = shapely.from_wkb(table['geometry'].to_numpy(zero_copy_only=False))
        height, floors = (table[name].to_numpy(zero_copy_only=False).astype(float) for name in ('height', 'num_floors'))
        guessed = np.isnan(height)
        height = np.where(guessed, floors * STOREY, height)
        centre = shapely.centroid(shapes)
        lats, lons = shapely.get_y(centre), shapely.get_x(centre)
        away = np.hypot((lons - lon) * east, (lats - lat) * north)
        chosen = np.nonzero(whole & (away < FAR_BUILDING) & (away > NEAR_BUILDING) & ~np.isnan(height) & (height > away * .003))[0]
        if not len(chosen): continue
        for i, ground in zip(chosen, np.maximum(elevation(lats[chosen], lons[chosen], 14), 0)):
            drawn = False
            for polygon in shapely.get_parts(shapes[i]):
                corner = (shapely.get_coordinates(shapely.get_exterior_ring(polygon)) - (lon, lat)) * (east, north)
                span, reach = np.hypot(*np.diff(corner, axis=0).T), np.maximum(np.hypot(*corner[:-1].T), 1)
                counts = np.clip((span / reach / math.radians(.04)).astype(int) + 2, 2, 4000)
                wall = np.concatenate([np.linspace(corner[j], corner[j + 1], n) for j, n in enumerate(counts)])
                distance = np.hypot(*wall.T)
                if distance.min() < NEAR_BUILDING: continue
                np.maximum.at(profile, bearing_bin(*wall.T), angle(ground + height[i] - eye, distance))
                drawn = True
            used += drawn
            estimated += drawn and bool(guessed[i])
    return profile, used, estimated


def bridge_profile(lat, lon, eye):
    """Arch and deck as two separate bands, so the sky shows between them."""
    u = np.linspace(0, 1, 6000)
    (south, west), (north, east) = BRIDGE['south'], BRIDGE['north']
    x = (west + (east - west) * u - lon) * math.radians(1) * RADIUS * math.cos(math.radians(lat))
    y = (south + (north - south) * u - lat) * math.radians(1) * RADIUS
    distance, bins = np.hypot(x, y), bearing_bin(x, y)
    curve = 1 - (2 * u - 1) ** 2
    pylon = (u < .035) | (u > .965)
    top = np.where(pylon, BRIDGE['pylon'], BRIDGE['spring'] + 20 + (BRIDGE['crown'] - BRIDGE['spring'] - 20) * curve)
    low = np.where(pylon, 0, BRIDGE['spring'] - 50 + (BRIDGE['crown'] - BRIDGE['depth'][1] - BRIDGE['spring'] + 50) * curve)
    bands = [np.zeros(BINS) for _ in range(4)]
    for band, height in zip(bands, (top, low, np.full_like(u, BRIDGE['deck'][1]), np.full_like(u, BRIDGE['deck'][0]))):
        band[bins] = np.maximum(angle(height - eye, distance), 0)
    # The span may cross north, so it is stored from its western end and wraps.
    first = int(bins[0])
    order = (first + np.arange((int(bins[-1]) - first) % BINS + 1)) % BINS
    return {'start': first, **{name: stored(band[order]) for name, band in zip(('archTop', 'archLow', 'deckTop', 'deckLow'), bands)}}


for kind in ('building', 'building_part'): download(kind)
places, audit = {}, {}
for place, (lat, lon, name) in VIEWPOINTS.items():
    eye = max(float(elevation(np.array([lat]), np.array([lon]), 14)[0]), 0) + EYE
    ground = terrain_profile(lat, lon, eye)
    built, used, estimated = building_profile(place, lat, lon, eye)
    places[place] = {'viewpoint': name, 'latitude': lat, 'longitude': lon, 'terrain': stored(ground), 'built': stored(built)}
    if place == 'sydney': places[place]['span'] = bridge_profile(lat, lon, eye)
    audit[place] = {'viewpoint': name, 'latitude': lat, 'longitude': lon, 'eyeMetres': round(eye, 1), 'buildings': int(used), 'heightsFromStoreys': int(estimated),
                    'highestTerrainDegrees': round(float(ground.max()), 2), 'highestTerrainBearing': round(float(ground.argmax()) * 360 / BINS, 1),
                    'highestBuildingDegrees': round(float(built.max()), 2), 'highestBuildingBearing': round(float(built.argmax()) * 360 / BINS, 1)}
    print(place, audit[place], flush=True)
root = Path(__file__).resolve().parent.parent
text = json.dumps({'schemaVersion': 1, 'stepDegrees': STEP, 'bins': BINS, 'places': places}, ensure_ascii=False, separators=(',', ':')) + '\n'
(root / 'src/skylines.json').write_text(text)
(root / 'docs/evidence/skylines-2026-12-24.json').write_text(json.dumps({
    'kind': 'skyline-profiles', 'acquired': ACQUIRED,
    'sources': [{'name': 'Overture Maps buildings and building parts', 'release': RELEASE, 'url': OVERTURE + f'release/{RELEASE}/theme=buildings/', 'licence': 'ODbL-1.0', 'attribution': '© OpenStreetMap contributors, Overture Maps Foundation'},
                {'name': 'Terrain Tiles on AWS (terrarium)', 'url': TERRAIN, 'attribution': 'See public/licences/skylines.txt'}],
    'method': {'bins': BINS, 'stepDegrees': STEP, 'eyeMetres': EYE, 'nearTerrainMetres': NEAR_TERRAIN, 'nearBuildingMetres': NEAR_BUILDING, 'farBuildingMetres': FAR_BUILDING, 'storeyMetres': STOREY, 'curvatureFactor': REFRACTION},
    'authored': {'harbourBridge': BRIDGE, 'note': 'The bridge outline, window lights and horizon glow are drawn, not measured.'},
    'places': audit, 'compiled': {'file': 'src/skylines.json', 'bytes': len(text.encode()), 'sha256': hashlib.sha256(text.encode()).hexdigest()},
    'limits': 'Trees, bridges other than the Harbour Bridge, masts and buildings without a height or storey count are missing. The profile is seen from the named viewpoint, up to 7 km from the coordinate used for the satellite geometry.',
}, ensure_ascii=False, indent=2) + '\n')
