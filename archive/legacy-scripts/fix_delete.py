import re

with open('main_v3.py', 'r', encoding='utf-8') as f:
    content = f.read()

# Replace qdrant.delete(collection_name=X, points_selector=PointIdsList(points=[Y]))
# With: tenant_delete(current_user.tenant_id, qdrant, X, Y)
delete_regex = re.compile(r'qdrant\.delete\(\s*collection_name=([^,]+),\s*points_selector=PointIdsList\(points=\[([^]]+)\]\)\s*\)')

def delete_replacer(match):
    collection = match.group(1).strip()
    point_id = match.group(2).strip()
    return f'tenant_delete(current_user.tenant_id, qdrant, {collection}, {point_id})'

content = delete_regex.sub(delete_replacer, content)

with open('main_v3.py', 'w', encoding='utf-8') as f:
    f.write(content)
