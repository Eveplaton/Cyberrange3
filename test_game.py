import os,tempfile
from fastapi.testclient import TestClient

def test_flow():
    with tempfile.TemporaryDirectory() as d:
        os.environ['DB']=d+'/test.db'
        os.environ['ADMIN_PASSWORD']='only-in-test-123'
        import app
        a,b=TestClient(app.app),TestClient(app.app)
        root=TestClient(app.app)
        def post(client,op,**kw):
            return client.post('/api',json=dict(op=op,**kw))
        def login(client,name):
            assert post(client,'login',name=name,password='only-in-test-123').is_success
        login(root,'admin')
        assert post(a,'create',value='Test').status_code==403
        for client,name in [(a,'alice'),(b,'bob')]:
            assert post(client,'register',name=name,password='only-in-test-123').is_success
            login(client,name)
        assert post(a,'phase',value='比赛中').status_code==403
        assert post(b,'assign',name='bob',items=['校赛裁判']).status_code==403
        assert post(root,'role',name='TestJudge',items=[app.permissions[2]]).is_success
        assert post(root,'assign',name='alice',items=['TestJudge']).is_success
        assert a.get('/api').json()['rights']==[False,False,True]
        assert post(root,'assign',name='alice',items=[]).is_success
        assert post(a,'phase',value='比赛中').status_code==403
        assert post(root,'toggle',name='bob').is_success
        assert not b.get('/api').json()['user']
        assert post(root,'toggle',name='bob').is_success
        login(b,'bob')
        def phase(v):
            assert root.post('/api',json=dict(op='phase',value=v)).is_success
        def submit(client,i,v):
            return client.post('/api',json=dict(op='submit',task=i,value=v))
        def score():
            return a.get('/api').json()['ranks'][0][1]
        assert a.get('/').is_success
        code=post(a,'create',value='Test').json().split('：')[-1]
        assert b.post('/api',json=dict(op='join',value=code)).is_success
        assert not submit(a,0,'00:12').is_success
        phase('比赛中')
        submit(a,0,'00:12')
        assert not submit(b,0,'00:12').is_success and score()==100
        phase('封榜中')
        submit(b,1,'3')
        assert score()==100
        phase('已结束')
        assert score()==250 and not submit(a,2,'89').is_success
        phase('复现中')
        assert submit(a,2,'89').is_success and score()==250
        print('PASS')

if __name__=='__main__':
    test_flow()
