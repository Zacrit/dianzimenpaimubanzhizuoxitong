import base64
import json

import requests
import urllib3
from Crypto.Cipher import PKCS1_v1_5
from Crypto.PublicKey import RSA

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)


PUBLIC_KEY_B64 = """MFwwDQYJKoZIhvcNAQEBBQADSwAwSAJBAKoR8mX0rGKLqzcWmOzbfj64K8ZIgOdH
nzkXSOVOZbFu/TJhZ7rFAN+eaGkl3C4buccQd/EjEsj9ir7ijT7h96MCAwEAAQ=="""


def rsa_encrypt(plain: str) -> str:
    """等价于 JSEncrypt 的 setPublicKey + encrypt，PKCS#1 v1.5 填充，输出 Base64"""
    der = base64.b64decode("".join(PUBLIC_KEY_B64.split()))
    pub_key = RSA.import_key(der)
    cipher = PKCS1_v1_5.new(pub_key)
    ct = cipher.encrypt(plain.encode("utf-8"))
    return base64.b64encode(ct).decode("ascii")


# ---------- 2. 登录参数 ----------
USERNAME = "admin"
PASSWORD_PLAIN = "admin123"


PASSWORD_ENC = rsa_encrypt(PASSWORD_PLAIN)
print("[*] 本次生成的 cookie password =", PASSWORD_ENC)

# 如果服务端要求 body 里也传密文，把这里改成 True
ENCRYPT_BODY_PASSWORD = False
body_password = PASSWORD_ENC if ENCRYPT_BODY_PASSWORD else PASSWORD_PLAIN


# ---------- 3. 请求 ----------
cookies = {
    "username": USERNAME,
    "rememberMe": "true",
    "password": PASSWORD_ENC,  # 动态生成的密文
}

headers = {
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "zh-CN,zh;q=0.9",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "Content-Type": "application/json;charset=UTF-8",
    "Origin": "http://mpzt.ksdyun.com:15201",
    "Pragma": "no-cache",
    "Referer": "http://mpzt.ksdyun.com:15201/login?redirect=%2Findex",
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/154.0.0.0 Safari/537.36"
    ),
    "isToken": "false",
    "repeatSubmit": "false",
}

payload = {
    "username": USERNAME,
    "password": body_password,
    "code": "",
    "uuid": "",
}

session = requests.Session()

resp = session.post(
    "http://mpzt.ksdyun.com:15201/api/login",
    headers=headers,
    cookies=cookies,
    data=json.dumps(payload, ensure_ascii=False),
    verify=False,
    timeout=15,
)

print("[*] status =", resp.status_code)
print("[*] resp   =", resp.text)

# 后续请求可以直接复用 session 里服务端下发的 cookie
# resp2 = session.get("http://mpzt.ksdyun.com:15201/api/xxx", verify=False)
