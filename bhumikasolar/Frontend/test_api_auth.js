import http from 'http';

async function testProjectsApiWithAuth() {
  const options = {
    hostname: 'localhost',
    port: 5002,
    path: '/login',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    }
  };

  // First login to get a token
  const loginData = JSON.stringify({
    mobile: '1111111111',
    password: '123456',
    role: 'CALLING_TEAM',
    platform: 'web'
  });

  const loginReq = http.request(options, (res) => {
    let data = '';
    res.on('data', (chunk) => {
      data += chunk;
    });
    res.on('end', () => {
      try {
        const loginResult = JSON.parse(data);
        console.log('Login response:', loginResult);
        
        if (loginResult.token) {
          // Now fetch projects with auth
          const projOptions = {
            hostname: 'localhost',
            port: 5002,
            path: '/api/projects',
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${loginResult.token}`,
              'Content-Type': 'application/json'
            }
          };

          const projReq = http.request(projOptions, (projRes) => {
            let projData = '';
            projRes.on('data', (chunk) => {
              projData += chunk;
            });
            projRes.on('end', () => {
              try {
                const projects = JSON.parse(projData);
                if (projects.projects && projects.projects.length > 0) {
                  const firstProject = projects.projects[0];
                  console.log('First project:', {
                    id: firstProject.id,
                    customerName: firstProject.customerName,
                    callingTeamMemberName: firstProject.callingTeamMemberName,
                    salesmanName: firstProject.salesmanName,
                    createdByUserId: firstProject.createdByUserId
                  });
                } else {
                  console.log('No projects found');
                }
              } catch (e) {
                console.log('Projects API response:', projData);
              }
            });
          });

          projReq.on('error', (e) => {
            console.error('Projects API test failed:', e.message);
          });

          projReq.end();
        }
      } catch (e) {
        console.log('Login failed:', data);
      }
    });
  });

  loginReq.on('error', (e) => {
    console.error('Login failed:', e.message);
  });

  loginReq.write(loginData);
  loginReq.end();
}

testProjectsApiWithAuth();
