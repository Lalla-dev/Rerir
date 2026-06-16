import os
from dotenv import load_dotenv
import google.generativeai as genai

load_dotenv()
env_val = os.getenv("GEMINI_API_KEY")
genai.configure(api_key=env_val)

print("Listing available models for this API key:")
try:
    for m in genai.list_models():
        if 'generateContent' in m.supported_generation_methods:
            print(f"- {m.name}")
except Exception as e:
    print(f"Failed to list models: {str(e)}")
