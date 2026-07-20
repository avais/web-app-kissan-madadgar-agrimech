import urllib.request
import json
import os

url = 'https://raw.githubusercontent.com/PakData/GISData/master/PAK-GeoJSON/PAK_adm3.json'
try:
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req) as response:
        data = json.loads(response.read().decode())
        
        punjab_features = []
        for feature in data.get('features', []):
            props = feature.get('properties', {})
            if str(props.get('NAME_1', '')).strip().lower() == 'punjab':
                feature['properties'] = {
                    'districtName': props.get('NAME_3', '') # District is adm3 in this dataset
                }
                punjab_features.append(feature)
                
        print(f"Total features: {len(data.get('features', []))}")
        print(f"Punjab features adm3: {len(punjab_features)}")
        names = set([f['properties']['districtName'] for f in punjab_features])
        print(f"Punjab districts in adm3: {len(names)}")
        print(f"Sample districts: {list(names)[:5]}")
        
        if len(punjab_features) > 0:
            out_data = {
                'type': 'FeatureCollection',
                'features': punjab_features
            }
            out_path = 'public/assets/punjab_districts.geojson'
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            with open(out_path, 'w', encoding='utf-8') as f:
                json.dump(out_data, f, separators=(',', ':'))
            print(f"Saved to {out_path}")
            print(f"File size: {os.path.getsize(out_path) / 1024:.2f} KB")

except Exception as e:
    print(f'Error: {e}')
