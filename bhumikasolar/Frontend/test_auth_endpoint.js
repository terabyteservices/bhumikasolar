import http from 'http';

async function testAuthEndpoint() {
  const options = {
    hostname: 'localhost',
    port: 5002,
    path: '/api/auth/login',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    }
  };

  const loginData = JSON.stringify({
    mobile: '1111111111',
    password: '123456',
    role: 'CALLING_TEAM',
    platform: 'web'
  });

  const req = http.request(options, (res) => {
    let data = '';
    res.on('data', (chunk) => {
      data += chunk;
    });
    res.on('end', () => {
      console.log('Auth API response:', data);
    });
  });

  req.on('error', (e) => {
    console.error('Auth API test failed:', e.message);
  });

  req.write(loginData);
  req.end();
}

testAuthEndpoint();
