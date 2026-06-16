import re

with open('main_v3.py', 'r', encoding='utf-8') as f:
    content = f.read()

content = re.sub(r'(limit=\d+)\s*\[0\]', r'\1)[0]', content)

sync_route_regex = re.compile(r'@(app|router)\.(get|post|put|delete|patch)\(([^)]+)\)\ndef ([a-zA-Z0-9_]+)\((.*?)\):', re.MULTILINE | re.DOTALL)

def inject_user_sync(match):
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
        
    return f"@{app_router}.{method}({route_args})\ndef {func_name}({new_args}):"

content = sync_route_regex.sub(inject_user_sync, content)

with open('main_v3.py', 'w', encoding='utf-8') as f:
    f.write(content)
