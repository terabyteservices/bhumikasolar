import http from 'http';

async function testProjectsApi() {
  const options = {
    hostname: 'localhost',
    port: 5002,
    path: '/api/projects',
    method: 'GET',
    headers: {
      'Content-Type': 'application/json'
    }
  };

  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (parsed.projects && parsed.projects.length > 0) {
            const firstProject = parsed.projects[0];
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
          console.log('Response:', data);
        }
        resolve();
      });
    });

    req.on('error', (e) => {
      console.error('API test failed:', e.message);
      resolve();
    });

    req.end();
  });
}

testProjectsApi();
