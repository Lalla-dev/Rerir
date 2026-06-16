import os
import sys
from dotenv import load_dotenv
import traceback

load_dotenv()

# Print environment variable info
env_name = "GEMINI_API_KEY"
env_val = os.getenv(env_name)
print(f"Variable name expected by code: {env_name}")
print(f"Whether it exists: {'yes' if env_val is not None else 'no'}")
if env_val is not None:
    print(f"Length of value: {len(env_val)}")
else:
    print("Length: N/A")

print("\n--- Gemini SDK Call ---")
try:
    import google.generativeai as genai
    from google.api_core import exceptions
    
    genai.configure(api_key=env_val)
    print("SDK Call: gemini_model.generate_content('Say hello')")
    
    gemini_model = genai.GenerativeModel('gemini-1.5-flash')
    response = gemini_model.generate_content("Say hello")
    print("Success. No error.")
except Exception as e:
    print("\n--- ERROR DETECTED ---")
    print(f"1. Exact exception: {type(e).__name__}")
    
    # Try to extract HTTP status and response body if it's a GoogleAPIError
    status_code = getattr(e, 'code', 'N/A')
    print(f"2. Exact HTTP status code: {status_code}")
    
    print("3. Exact response body:")
    print(str(e))
    
    print("\n--- Full Stack Trace ---")
    traceback.print_exc()
