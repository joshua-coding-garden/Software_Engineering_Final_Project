"""Local demonstration applicant authentication, separate from admin sessions."""
import secrets
import time
import subprocess
import sys
from collections import deque
from getpass import getpass
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

from dotenv import dotenv_values, set_key
from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates
from . import model
from .admin_auth import _hash, _same

BASE = Path(__file__).resolve().parent
ENV = BASE / '.env'
COOKIE = 'ncnu_reservation_applicant_session'
LOGIN_COOKIE = 'ncnu_reservation_applicant_nonce'
TTL = 7200
ACCOUNTS = {
    'student@example.com': 'RESERVATION_STUDENT_PASSWORD_HASH',
    'teacher@example.com': 'RESERVATION_TEACHER_PASSWORD_HASH',
    'staff@example.com': 'RESERVATION_STAFF_PASSWORD_HASH',
}
router = APIRouter(prefix='/reservations')
templates = Jinja2Templates(directory=str(BASE / 'templates'))
_sessions = {}
_attempts = deque()
_lock = Lock()


def _local(request):
    if request.url.hostname not in ('127.0.0.1', 'localhost'):
        raise HTTPException(400, '申請者登入僅供本機展示使用')


def _same_origin(request):
    # Browser POSTs must originate from this application, not another local port.
    origin = request.headers.get('origin')
    if not origin:
        referer = urlsplit(request.headers.get('referer', ''))
        origin = f'{referer.scheme}://{referer.netloc}'
    if origin != f'{request.url.scheme}://{request.url.netloc}':
        raise HTTPException(403, '無效的表單來源')


def _session(request):
    now = time.monotonic()
    with _lock:
        for token, data in list(_sessions.items()):
            if data[2] <= now:
                _sessions.pop(token, None)
        return _sessions.get(request.cookies.get(COOKIE))


def require_applicant(request: Request):
    session = _session(request)
    if session is None:
        if request.method in ('GET', 'HEAD') and not request.url.path.startswith('/reservations/api/'):
            raise HTTPException(303, headers={'Location': '/reservations/login', 'Cache-Control': 'no-store'})
        raise HTTPException(401, '請先登入申請者帳號', headers={'Cache-Control': 'no-store'})
    _local(request)
    if request.method not in ('GET', 'HEAD', 'OPTIONS'):
        _same_origin(request)
    request.state.applicant_logout_csrf = session[1]
    return session[0]


def _page(request, error=None, code=200):
    nonce = secrets.token_urlsafe(32)
    response = templates.TemplateResponse(request=request, name='user_login.html', context={
        'user': {'name': '尚未登入', 'department': '借用管理', 'role': '訪客'},
        'login_nonce': nonce, 'error': error,
    }, status_code=code)
    response.set_cookie(LOGIN_COOKIE, nonce, max_age=600, httponly=True,
                        samesite='strict', path='/reservations', secure=request.url.scheme == 'https')
    response.headers['Cache-Control'] = 'no-store'
    return response


@router.get('/login')
def login_page(request: Request):
    _local(request)
    if _session(request):
        return RedirectResponse('/reservations/', status_code=303)
    return _page(request)


@router.post('/login')
def login(request: Request, email: str = Form(...), password: str = Form(...), login_nonce: str = Form(...)):
    _local(request)
    _same_origin(request)
    nonce = request.cookies.get(LOGIN_COOKIE, '')
    if not nonce or not _same(nonce, login_nonce):
        return _page(request, '登入表單已失效，請再試一次。', 403)
    now = time.monotonic()
    with _lock:
        while _attempts and now - _attempts[0] >= 60:
            _attempts.popleft()
        if len(_attempts) >= 10:
            return _page(request, '登入嘗試過多，請稍後再試。', 429)
        _attempts.append(now)
    email = email.strip().lower()
    config = dotenv_values(ENV)
    key = ACCOUNTS.get(email)
    encoded = config.get(key, '') if key else ''
    # Use a dummy hash for unknown or unconfigured accounts.
    try:
        salt, expected = (encoded or ('00' * 16 + '$' + '00' * 32)).split('$', 1)
        actual = _hash(password, bytes.fromhex(salt)) if len(password) <= 256 else ''
    except ValueError:
        return _page(request, '登入設定無效，請聯絡管理員。', 503)
    if not encoded or not _same(actual, expected):
        return _page(request, '帳號或密碼錯誤。', 401)
    user = model.get_login_user(email)
    if not user:
        return _page(request, '帳號或密碼錯誤。', 401)
    token = secrets.token_urlsafe(32)
    with _lock:
        _sessions.pop(request.cookies.get(COOKIE), None)
        _sessions[token] = (user['id'], secrets.token_urlsafe(32), time.monotonic() + TTL)
    response = RedirectResponse('/reservations/', status_code=303, headers={'Cache-Control': 'no-store'})
    response.set_cookie(COOKIE, token, max_age=TTL, httponly=True, samesite='strict',
                        path='/reservations', secure=request.url.scheme == 'https')
    response.delete_cookie(LOGIN_COOKIE, path='/reservations')
    return response


@router.post('/logout')
def logout(request: Request, csrf_token: str = Form(...)):
    require_applicant(request)
    if not _same(csrf_token, request.state.applicant_logout_csrf):
        raise HTTPException(403, '無效的表單驗證')
    with _lock:
        _sessions.pop(request.cookies.get(COOKIE), None)
    response = RedirectResponse('/reservations/login', status_code=303, headers={'Cache-Control': 'no-store'})
    response.delete_cookie(COOKIE, path='/reservations')
    return response


def configure():
    relative = 'modules/reservations/.env'
    if not ENV.is_file() or subprocess.check_output(['git','ls-files','--',relative]).strip() or subprocess.run(['git','check-ignore','-q',relative]).returncode:
        raise SystemExit('Private .env must exist, be ignored and untracked.')
    demo = '--demo' in sys.argv
    if demo:
        print('LOCAL DEMO ONLY: all three test accounts use the password you enter.')
        password = getpass('Set demo applicant password: ')
        if not 1 <= len(password) <= 256 or password != getpass('Confirm password: '):
            raise SystemExit('Invalid password or mismatch.')
        passwords = {key: password for key in ACCOUNTS.values()}
    else:
        passwords = {}
        for email, key in ACCOUNTS.items():
            password = getpass(f'Password for {email}: ')
            if not 12 <= len(password) <= 256 or password != getpass('Confirm password: '):
                raise SystemExit('Use 12-256 characters; confirmation must match.')
            passwords[key] = password
    for key, password in passwords.items():
        salt = secrets.token_bytes(16)
        ok, _, _ = set_key(str(ENV), key, salt.hex() + '$' + _hash(password, salt))
        if not ok:
            raise SystemExit('Could not save password hash.')
    print('Applicant passwords configured. Restart website.')


if __name__ == '__main__':
    configure()
