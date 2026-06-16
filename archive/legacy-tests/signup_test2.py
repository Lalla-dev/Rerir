import urllib.request
import json
import time

url = "https://uxyvadidakddtwuinxib.supabase.co/auth/v1/signup"
data = json.dumps({"email": f"audit_{time.time()}@example.com", "password": "Password123!"}).encode()
headers = {
    "apikey": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV4eXZhZGlkYWtkZHR3dWlueGliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1OTM0ODYsImV4cCI6MjA5NzE2OTQ4Nn0.htMQeFYOZM6ZhBMcc8h6FTgkJAdJWamldIioqFQADYU",
    "Content-Type": "application/json"
}
req = urllib.request.Request(url, data=data, headers=headers, method="POST")
try:
    with urllib.request.urlopen(req) as res:
        print("Signup success:")
        print(res.read().decode())
except Exception as e:
    print("Signup failed:")
    print(e.read().decode())
