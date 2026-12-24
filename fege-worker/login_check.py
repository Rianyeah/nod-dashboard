import os,http.client,json
def hit(url,body=None,cookie="",origin="https://nod-dev.mtii.web.id"):
    c=http.client.HTTPConnection("127.0.0.1",8102,timeout=10)
    c.request("POST" if body is not None else "GET",url,json.dumps(body) if body is not None else None,{"Content-Type":"application/json","Origin":origin,"Cookie":cookie})
    r=c.getresponse()
    r.read()
    return r.status,r.getheader("set-cookie")
assert hit("/")[0]==200
assert hit("/api/v1/session")[0]==401
assert hit("/api/v1/management-data/fege",{"sizes":[100]})[0]==401
creds={"username":"fege-tester","password":os.environ["FEGE_TEST_PASSWORD"]}
assert hit("/api/v1/login",creds,origin="https://example.invalid")[0]==403
code,cookie=hit("/api/v1/login",creds)
assert code==200 and "HttpOnly" in cookie and "Secure" in cookie
assert hit("/api/v1/session",cookie=cookie.split(";")[0])[0]==200
print("Isolated login and permission tests passed")
