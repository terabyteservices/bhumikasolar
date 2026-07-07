const fetch = require('node-fetch');

async function checkLiveReviews() {
    try {
        const url = 'https://bhumika.numericafusion.com/api/reviews?limit=5';
        console.log('Fetching:', url);

        // Note: attempting without token first to see if it's public or returns 401
        // If 401, we know auth is working but maybe the app's token is the issue.
        const response = await fetch(url);

        console.log('Status:', response.status);
        if (response.ok) {
            const data = await response.json();
            console.log('Reviews count:', data.reviews ? data.reviews.length : 0);
            console.log('First review:', data.reviews ? data.reviews[0] : 'None');
        } else {
            console.log('Response text:', await response.text());
        }
    } catch (error) {
        console.error('Error:', error);
    }
}

checkLiveReviews();
