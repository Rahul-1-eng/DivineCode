import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';
import { Rate } from 'k6/metrics';
import { sleep } from 'k6';

const failedSubmissionChecks = new Rate('failed_submission_checks');
const apiBaseUrl = (__ENV.API_BASE_URL || '').replace(/\/+$/, '');
const contestId = __ENV.CONTEST_ID || '';
const contestProblemId = __ENV.CONTEST_PROBLEM_ID || '';
const userTokens = JSON.parse(__ENV.TEST_USER_TOKENS || '[]');
const sourceCode = __ENV.SUBMISSION_CODE || 'print(1)\n';
const language = __ENV.SUBMISSION_LANGUAGE || 'python';

export const options = {
  scenarios: {
    submissions: {
      executor: 'constant-arrival-rate',
      rate: 1000,
      timeUnit: '1m',
      duration: __ENV.TEST_DURATION || '1m',
      preAllocatedVUs: 500,
      maxVUs: 500,
      exec: 'submitCode',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000'],
    failed_submission_checks: ['rate<0.01'],
  },
};

export function setup() {
  if (!apiBaseUrl || !contestId || !contestProblemId) {
    throw new Error('Set API_BASE_URL, CONTEST_ID, and CONTEST_PROBLEM_ID for an isolated test deployment.');
  }
  if (
    userTokens.length < 500 ||
    userTokens.some((token) => typeof token !== 'string' || !token.trim()) ||
    new Set(userTokens).size < 500
  ) {
    throw new Error('TEST_USER_TOKENS must be a JSON array of 500 distinct, valid test-user bearer tokens.');
  }

  const health = http.get(`${apiBaseUrl}/health`, { tags: { name: 'health' } });
  if (health.status !== 200) {
    throw new Error(`Target health check failed with HTTP ${health.status}; refusing to generate load.`);
  }
  const healthData = health.json();
  if (
    healthData?.status !== 'ok' ||
    healthData?.checks?.database?.status !== 'ok' ||
    healthData?.checks?.redis?.status !== 'ok' ||
    healthData?.checks?.queue?.status !== 'ok'
  ) {
    throw new Error('Target health check did not report healthy database and Redis dependencies.');
  }
}

export function submitCode() {
  const iteration = exec.scenario.iterationInTest;
  const token = userTokens[iteration % userTokens.length];
  const response = http.post(
    `${apiBaseUrl}/api/v2/contests/${encodeURIComponent(contestId)}/submissions`,
    JSON.stringify({
      contestProblemId,
      code: sourceCode,
      language,
    }),
    {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      tags: { name: 'create_queued_submission' },
    },
  );

  const accepted = check(response, {
    'submission accepted for asynchronous judging': (res) => {
      if (res.status !== 201) return false;
      try {
        const body = res.json();
        return body.queued === true && typeof body.id === 'string' && body.id.length > 0;
      } catch {
        return false;
      }
    },
  });
  failedSubmissionChecks.add(!accepted);
  sleep(30);
}
