import { apiFetch } from '../services/apiClient';

async function testProjectsApi() {
  try {
    console.log('Testing /api/projects endpoint...');
    const res = await apiFetch('/api/projects');
    const data = await res.json();

    if (data.projects && data.projects.length > 0) {
      const firstProject = data.projects[0];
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
    console.error('API test failed:', e);
  }
}

testProjectsApi();
