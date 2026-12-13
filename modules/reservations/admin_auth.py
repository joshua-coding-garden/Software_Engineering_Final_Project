"""Local reservation administrator authentication; no shared production SSO."""
import hashlib
import subprocess
import sys
import secrets
import time
from collections import deque
from getpass import getpass
from pathlib import Path
from threading import Lock

from dotenv import dotenv_values, set_key
from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates

BASE = Path(__file__).resolve().parent
ENV = BASE / '.env'
COOKIE = 'ncnu_reservation_admin_session'
LOGIN_COOKIE = 'ncnu_reservation_login_nonce'
TTL = 7200
ITERATIONS = 600000
router = APIRouter(prefix='/admin')
templates = Jinja2Templates(directory=str(BASE / 'templates'))
_sessions = {}
_attempts = deque()
_lock = Lock()


def _hash(password, salt):
    return hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, ITERATIONS).hex()


def _same(a, b):
    return secrets.compare_digest(a.encode('utf-8'), b.encode('utf-8'))


def _local(request):
    if request.url.hostname not in ('127.0.0.1', 'localhost'):
        raise HTTPException(400, '管理員功能僅供本機展示使用')


def _prune(now):
    for token, expires in list(_sessions.items()):
        if expires <= now:
            _sessions.pop(token, None)


def logged_in(request):
    now = time.monotonic()
    with _lock:
        _prune(now)
        return request.cookies.get(COOKIE) in _sessions


def require_admin(request: Request):
    _local(request)
    if not logged_in(request):
        if request.method in ('GET', 'HEAD'):
            raise HTTPException(303, headers={'Location': '/admin/login', 'Cache-Control': 'no-store'})
        raise HTTPException(403, '請先登入管理員帳號', headers={'Cache-Control': 'no-store'})


def _page(request, error=None, code=200):
    nonce = secrets.token_urlsafe(32)
    response = templates.TemplateResponse(request=request, name='admin_login.html', context={
        'user': {'name': '尚未登入', 'department': '管理員專區', 'role': '訪客'},
        'login_nonce': nonce, 'error': error,
    }, status_code=code)
    response.set_cookie(LOGIN_COOKIE, nonce, max_age=600, httponly=True,
                        samesite='strict', path='/admin', secure=request.url.scheme == 'https')
    response.headers['Cache-Control'] = 'no-store'
    return response


@router.get('/login')
def login_page(request: Request):
    _local(request)
    if logged_in(request):
        return RedirectResponse('/admin/', status_code=303)
    return _page(request)


@router.post('/login')
def login(request: Request, username: str = Form(...), password: str = Form(...), login_nonce: str = Form(...)):
    _local(request)
    nonce = request.cookies.get(LOGIN_COOKIE, '')
    if not nonce or not _same(nonce, login_nonce):
        return _page(request, '登入表單已失效，請再試一次。', 403)
    config = dotenv_values(ENV)
    encoded = config.get('RESERVATION_ADMIN_PASSWORD_HASH') or ''
    if not encoded:
        return _page(request, '尚未設定管理員密碼，請先於本機完成設定。', 503)
    now = time.monotonic()
    with _lock:
        while _attempts and now - _attempts[0] >= 60:
            _attempts.popleft()
        if len(_attempts) >= 5:
            return _page(request, '登入嘗試過多，請稍後再試。', 429)
        _attempts.append(now)
    try:
        salt_hex, expected = encoded.split('$', 1)
        actual = _hash(password, bytes.fromhex(salt_hex)) if len(password) <= 256 else ''
    except ValueError:
        return _page(request, '管理員密碼設定無效。', 503)
    if not (_same(username, 'admin') & _same(actual, expected)):
        return _page(request, '帳號或密碼錯誤。', 401)
    token = secrets.token_urlsafe(32)
    with _lock:
        _prune(time.monotonic())
        _sessions.pop(request.cookies.get(COOKIE), None)
        _sessions[token] = time.monotonic() + TTL
        _attempts.clear()
    response = RedirectResponse('/admin/', status_code=303, headers={'Cache-Control': 'no-store'})
    response.set_cookie(COOKIE, token, max_age=TTL, httponly=True, samesite='strict',
                        path='/admin', secure=request.url.scheme == 'https')
    response.delete_cookie(LOGIN_COOKIE, path='/admin')
    return response


@router.post('/logout')
def logout(request: Request, csrf_token: str = Form(...)):
    from .admin_app import CSRF_TOKEN
    require_admin(request)
    if not _same(csrf_token, CSRF_TOKEN):
        raise HTTPException(403, '無效的表單驗證')
    with _lock:
        _sessions.pop(request.cookies.get(COOKIE), None)
    response = RedirectResponse('/admin/login', status_code=303, headers={'Cache-Control': 'no-store'})
    response.delete_cookie(COOKIE, path='/admin')
    return response


def configure():
    if not ENV.is_file():
        raise SystemExit('Missing modules/reservations/.env')
    relative = 'modules/reservations/.env'
    if subprocess.check_output(['git', 'ls-files', '--', relative]).strip() or subprocess.run(['git', 'check-ignore', '-q', relative]).returncode != 0:
        raise SystemExit('Private .env must be ignored and untracked.')
    demo = '--demo' in sys.argv
    minimum = 1 if demo else 12
    if demo:
        print('LOCAL DEMO ONLY: weak passwords must not be used in deployment.')
    password = getpass('Set admin password: ')
    if not minimum <= len(password) <= 256:
        raise SystemExit(f'Password must be {minimum}-256 characters.')
    if password != getpass('Confirm password: '):
        raise SystemExit('Passwords do not match.')
    salt = secrets.token_bytes(16)
    ok, _, _ = set_key(str(ENV), 'RESERVATION_ADMIN_PASSWORD_HASH', salt.hex() + '$' + _hash(password, salt))
    if not ok:
        raise SystemExit('Could not save password hash.')
    print('Admin password configured. Username: admin. Restart website.')


if __name__ == '__main__':
    configure()
