import { expect, test } from '@playwright/test';

test.describe('jobs$11:11 End-to-End User Journey', () => {
  test('completes 10-step Sambo onboarding, evaluates LinkedIn job, applies, tracks responses, and queries Sambo AI', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('jobs1111_force_local', '1');
    });
    await page.goto('/');

    // First screen must be Sambo AI conversational onboarding
    await expect(page.getByText("Hey! I'm Sambo, your personal AI job application assistant.")).toBeVisible();

    // Sign up via conversational card
    await page.getByLabel('Full Name').fill('Aarav Sharma');
    await page.getByLabel('Email Address').fill('aarav@cse.edu');
    await page.getByLabel('Password').fill('SecurePass123!');
    await page.getByRole('button', { name: 'Start Onboarding with Sambo' }).click();

    // Step 1: Upload TXT resume and review extracted fields
    await expect(page.getByText('Step 1 of 10')).toBeVisible();
    const resumeContent = [
      'Aarav Sharma',
      'aarav@cse.edu | +91 9876543210',
      'NIT Trichy',
      'B.Tech in Computer Science and Engineering 2026',
      'CGPA: 8.8',
      'Skills: TypeScript, Java, React, PostgreSQL, Docker, Git',
    ].join('\n');

    await page.getByTestId('resume-file-input').setInputFiles({
      name: 'aarav_resume.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(resumeContent, 'utf-8'),
    });

    await expect(page.getByText('Uploaded: aarav_resume.txt')).toBeVisible({ timeout: 25000 });
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 2: Educational Information
    await expect(page.getByText('Step 2 of 10')).toBeVisible();
    await page.getByLabel('College / University').fill('NIT Trichy');
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 3: CSE Job Roles
    await expect(page.getByText('Step 3 of 10')).toBeVisible();
    await page.getByRole('button', { name: 'Software Engineer', exact: true }).click();
    await page.getByRole('button', { name: 'Backend Developer', exact: true }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 4: Employment Type
    await expect(page.getByText('Step 4 of 10')).toBeVisible();
    await page.getByRole('button', { name: 'Full-time', exact: true }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 5: Experience Level
    await expect(page.getByText('Step 5 of 10')).toBeVisible();
    await page.getByRole('button', { name: 'Fresher', exact: true }).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 6: Job Location
    await expect(page.getByText('Step 6 of 10')).toBeVisible();
    await page.getByRole('button', { name: 'Bangalore', exact: true }).click();
    await page.getByRole('button', { name: 'Remote', exact: true }).first().click();
    await page.getByRole('button', { name: 'Remote', exact: true }).nth(1).click();
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 7: Salary Expectations
    await expect(page.getByText('Step 7 of 10')).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 8: Additional Preferences
    await expect(page.getByText('Step 8 of 10')).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 9: LinkedIn Connection Guide
    await expect(page.getByText('Step 9 of 10')).toBeVisible();
    await expect(page.getByText(/NEVER request, read, or store your LinkedIn password/i)).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();

    // Step 10: Profile Review & Activate Sambo
    await expect(page.getByText('Step 10 of 10')).toBeVisible();
    await page.getByRole('button', { name: 'Activate Sambo' }).click();

    // Redirected to Dashboard with real 0/20 stats and Portal Agent connection cards
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Welcome back, Aarav Sharma')).toBeVisible();
    await expect(page.getByText('linkedin Agent')).toBeVisible();
    await expect(page.getByText('naukri Agent')).toBeVisible();
    await expect(page.getByText('0 / 20').first()).toBeVisible();

    // Navigate to Discover Jobs & evaluate a LinkedIn job
    await page.getByRole('link', { name: 'Discover Jobs' }).click();
    await page.getByRole('button', { name: 'Evaluate LinkedIn Job' }).click();
    await page.getByLabel('Job Title').fill('Software Engineer');
    await page.getByLabel('Company').fill('Stripe');
    await page.getByLabel('Location').fill('Bangalore');
    await page.getByLabel('LinkedIn Job URL').fill('https://www.linkedin.com/jobs/view/99887766/');
    await page.getByLabel('Job Description').fill('Looking for a Software Engineer skilled in TypeScript, React, PostgreSQL, and Docker.');
    await page.getByRole('button', { name: 'Analyze & Score Match' }).click();

    await expect(page.getByText(/% • Strong Match/)).toBeVisible({ timeout: 25000 });

    // Evaluate a Naukri job and verify cross-portal filtering
    await page.getByRole('button', { name: 'Evaluate LinkedIn Job' }).click();
    await page.getByLabel('Source Portal').selectOption('naukri');
    await page.getByLabel('Job Title').fill('Backend Developer');
    await page.getByLabel('Company').fill('Zoho');
    await page.getByLabel('Location').fill('Chennai');
    await page.getByLabel('LinkedIn Job URL').fill('https://www.naukri.com/job-listings-backend-developer-zoho-12345678');
    await page.getByLabel('Job Description').fill('Seeking a Java and TypeScript Backend Developer in Chennai.');
    await page.getByRole('button', { name: 'Analyze & Score Match' }).click();

    await page.getByLabel('Filter by portal').selectOption('naukri');
    await expect(page.getByText('Backend Developer')).toBeVisible();
    await page.getByLabel('Filter by portal').selectOption('linkedin');

    // Confirm & Record Application for Stripe
    await page.getByRole('button', { name: /Confirm & Record Application/i }).first().click();
    await expect(page.getByText(/Application recorded \(1\/20 used today\)/i)).toBeVisible();

    // Verify Overview KPIs and progress updated from actual store
    await page.getByRole('link', { name: 'Overview' }).click();
    await expect(page.getByText('1 / 20').first()).toBeVisible();

    // Verify My Applications lists Stripe
    await page.getByRole('link', { name: 'My Applications' }).click();
    await expect(page.getByRole('cell', { name: 'Stripe' })).toBeVisible();

    // Record a response update
    await page.getByRole('link', { name: 'Responses' }).click();
    await page.getByRole('button', { name: 'Record Response Update' }).click();
    await page.getByLabel('Notes').fill('Recruiter invited for technical screen.');
    await page.getByRole('button', { name: 'Save Response' }).click();
    await expect(page.locator('span').filter({ hasText: /^User Entered$/ })).toBeVisible();
    await expect(page.getByText('Recruiter invited for technical screen.')).toBeVisible();

    // Query Sambo AI Chat (powered by live NVIDIA Nemotron)
    await page.getByRole('link', { name: 'Sambo AI' }).click();
    await page.getByRole('button', { name: 'How many applications have you submitted today?' }).click();
    await expect(page.getByText(/1.*20|submitted 1|1 application/i).first()).toBeVisible({ timeout: 25000 });
  });
});
