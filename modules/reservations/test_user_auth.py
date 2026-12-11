from fastapi.testclient import TestClient
import pytest
from . import model, user_auth
from .unified_app import app
from .dev_app import app as dev_app

ORIGIN = {'Origin': 'http://127.0.0.1'}


@pytest.fixture
def accounts(monkeypatch, applicant_test_login):
    users = {
        'student@example.com': {'id': 1, 'name': '測試學生', 'role': '學生', 'department': '資管系', 'email': 'student@example.com', 'phone': ''},
        'teacher@example.com': {'id': 2, 'name': '測試教師', 'role': '教師', 'department': '資管系', 'email': 'teacher@example.com', 'phone': ''},
    }
    monkeypatch.setattr(model, 'get_login_user', lambda email: users.get(email))
    monkeypatch.setattr(model, 'get_user', lambda uid: next((u for u in users.values() if u['id'] == uid), None))
    monkeypatch.setattr(model, 'get_spaces', lambda: [])
    monkeypatch.setattr(model, 'get_items', lambda: [])
    monkeypatch.setattr(model, 'get_reservations', lambda uid: [])
    return applicant_test_login


def test_guest_applicant_pages():
    with TestClient(app, base_url='http://127.0.0.1') as c:
        for path in ('/', '/new', '/schedule', '/1/detail', '/1/edit'):
            response = c.get('/reservations' + path, follow_redirects=False)
            assert response.status_code == 303
            assert response.headers['location'] == '/reservations/login'
        for path in ('/api/options', '/api/list'):
            assert c.get('/reservations' + path).status_code == 401


def test_guest_applicant_mutations(monkeypatch):
    def unexpected(*args, **kwargs):
        pytest.fail('Guest must not reach database mutation')
    for name in ('create_reservation', 'update_reservation', 'delete_reservation', 'submit_draft'):
        monkeypatch.setattr(model, name, unexpected)
    with TestClient(dev_app, base_url='http://127.0.0.1') as c:
        form = {'space_id':'1', 'reserve_date':'2027-01-01',
                'start_time':'09:00', 'end_time':'10:00', 'event_name':'Test',
                'event_host':'Tester', 'participants':'Students', 'participant_count':'1'}
        for path in ('/new', '/1/edit'):
            assert c.post('/reservations' + path, data=form, headers=ORIGIN, follow_redirects=False).status_code == 401
        for path in ('/1/delete', '/1/submit'):
            assert c.post('/reservations' + path, headers=ORIGIN, follow_redirects=False).status_code == 401


def test_wrong_password(accounts):
    with TestClient(app, base_url='http://127.0.0.1') as c:
        page = c.get('/reservations/login')
        nonce = page.cookies.get(user_auth.LOGIN_COOKIE)
        r = c.post('/reservations/login', data={'email':'student@example.com','password':'wrong','login_nonce':nonce}, headers=ORIGIN, follow_redirects=False)
        assert r.status_code == 401
        assert c.cookies.get(user_auth.COOKIE) is None
        accounts(c)
        r = c.get('/reservations/api/options')
        assert r.status_code == 200
        assert r.json()['user']['id'] == 1
        assert r.headers['cache-control'] == 'no-store'


def test_applicant_logout(accounts):
    with TestClient(app, base_url='http://127.0.0.1') as c:
        accounts(c)
        token = c.cookies.get(user_auth.COOKIE)
        csrf = user_auth._sessions[token][1]
        page = c.get('/reservations/')
        assert 'action="/reservations/logout"' in page.text
        assert c.post('/reservations/logout', data={'csrf_token':'wrong'}, headers=ORIGIN).status_code == 403
        r = c.post('/reservations/logout', data={'csrf_token':csrf}, headers=ORIGIN, follow_redirects=False)
        assert r.status_code == 303
        assert c.cookies.get(user_auth.COOKIE) is None
        c.cookies.set(user_auth.COOKIE, token, domain='127.0.0.1', path='/reservations')
        assert c.get('/reservations/api/list').status_code == 401


def test_applicant_sessions_are_separate(accounts):
    with TestClient(app, base_url='http://127.0.0.1') as a, TestClient(app, base_url='http://127.0.0.1') as b:
        accounts(a, 'student@example.com')
        accounts(b, 'teacher@example.com')
        assert a.get('/reservations/api/options').json()['user']['id'] == 1
        assert b.get('/reservations/api/options').json()['user']['id'] == 2
        assert a.get('/admin/', follow_redirects=False).status_code == 303


def test_cross_origin_mutation_blocked(accounts, monkeypatch):
    def unexpected(*args, **kwargs):
        pytest.fail('Cross-origin request reached mutation')
    monkeypatch.setattr(model, 'delete_reservation', unexpected)
    with TestClient(app, base_url='http://127.0.0.1') as c:
        accounts(c)
        r = c.post('/reservations/1/delete', headers={'Origin': 'http://127.0.0.1:8001'}, follow_redirects=False)
        assert r.status_code == 403
