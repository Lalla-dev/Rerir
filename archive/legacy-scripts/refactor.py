import re

with open('main_v3.py', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Add current_user to all route definitions
route_regex = re.compile(r'@(app|router)\.(get|post|put|delete|patch)\(([^)]+)\)\nasync def ([a-zA-Z0-9_]+)\((.*?)\):', re.MULTILINE | re.DOTALL)

def inject_user(match):
    app_router = match.group(1)
    method = match.group(2)
    route_args = match.group(3)
    func_name = match.group(4)
    args = match.group(5)
    
    if 'current_user' in args:
        return match.group(0)
        
    if args.strip() == '':
        new_args = 'current_user: UserModel = Depends(get_current_user)'
    else:
        new_args = args + ', current_user: UserModel = Depends(get_current_user)'
        
    return f"@{app_router}.{method}({route_args})\nasync def {func_name}({new_args}):"

content = route_regex.sub(inject_user, content)

# 2. Add tenant filter to qdrant.scroll
# Find: scroll_filter=Filter(must=[...])
# Replace with: scroll_filter=build_tenant_filter(current_user.tenant_id, Filter(must=[...]))
def scroll_replacer(match):
    prefix = match.group(1)
    filter_expr = match.group(2)
    if 'build_tenant_filter' in filter_expr:
        return match.group(0)
    return f"{prefix}scroll_filter=build_tenant_filter(current_user.tenant_id, {filter_expr})"

# A common pattern: scroll_filter=Filter(...)
content = re.sub(r'(qdrant\.scroll\(\s*collection_name=[^,]+,\s*)scroll_filter=(Filter\([^)]+\))(.*?\))', scroll_replacer, content, flags=re.DOTALL)

# For scrolls without scroll_filter, we add it.
# E.g. qdrant.scroll(collection_name=COLLECTION_NAME, limit=100) -> qdrant.scroll(collection_name=COLLECTION_NAME, scroll_filter=build_tenant_filter(current_user.tenant_id), limit=100)
def scroll_no_filter_replacer(match):
    call_start = match.group(1)
    args = match.group(2)
    if 'scroll_filter' in args or 'build_tenant_filter' in args:
        return match.group(0)
    return f"{call_start}scroll_filter=build_tenant_filter(current_user.tenant_id), {args}"

content = re.sub(r'(qdrant\.scroll\()([^)]+)\)', scroll_no_filter_replacer, content, flags=re.DOTALL)

# 3. Add tenant_id to qdrant.upsert
# Qdrant upsert usually looks like: payload=payload
# We will inject payload["tenant_id"] = current_user.tenant_id right before the upsert calls.
# Let's find qdrant.upsert(...)
upsert_regex = re.compile(r'qdrant\.upsert\(')

def inject_tenant_into_payload(content):
    # This is tricky using regex. 
    # A safer approach: I will do this manually for the key endpoints, or write a more robust parser.
    # Actually, replacing `qdrant.upsert` with a custom function `tenant_upsert` is easier!
    return content.replace("qdrant.upsert(", "tenant_upsert(current_user.tenant_id, qdrant, ")

content = inject_tenant_into_payload(content)

with open('main_v3.py', 'w', encoding='utf-8') as f:
    f.write(content)
