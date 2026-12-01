#!/usr/bin/env node
import * as path from 'path';
import { App, Tags } from 'aws-cdk-lib';
import { FormsStack } from '../lib/forms-stack';
import { HostingStack } from '../lib/hosting-stack';
import { ContentStack } from '../lib/content-stack';
import { BudgetStack } from '../lib/budget-stack';
import { GitHubDeployStack } from '../lib/github-deploy-stack';

const app = new App();

// Settings live in cdk.json under "context". Empty strings mean "not set yet".
const ctx = (key: string): string | undefined => {
  const value = app.node.tryGetContext(key);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
};

const account = process.env.CDK_DEFAULT_ACCOUNT;
// All website data stays in Canada.
const region = 'ca-central-1';
const prNumber = ctx('prNumber');
const suffix = prNumber ? `-pr${prNumber}` : "";

// Website forms. Leave formsEmail empty and the forms stay in preview mode.
const formsEmail = ctx('formsEmail');
// Not made for PR previews: the email address can only be registered in SES once per region.
const forms = formsEmail && !prNumber
  ? new FormsStack(app, `AwsMississaugaForms${suffix}`, {
      env: { account, region },
      description: 'AWS User Group Mississauga website: form API, submissions table and email alerts',
      toEmail: formsEmail,
      fromEmail: ctx('formsFromEmail'),
      keepDays: Number(ctx('formsKeepDays') ?? '365'),
      isEphemeral: prNumber ? true : false
    })
  : undefined;

// Tables and storage for website content and pictures (the admin portal is built separately).
const content = new ContentStack(app, `AwsMississaugaContent${suffix}`, {
  env: { account, region },
  description: 'AWS User Group Mississauga website: content table and picture storage',
  // Production content cannot be deleted by mistake. PR stacks must stay easy to delete.
  terminationProtection: !prNumber,
  isEphemeral: prNumber ? true : false,
});

const hostedZoneId = ctx('hostedZoneId');
const hostedZoneName = ctx('hostedZoneName');

new HostingStack(app, `AwsMississaugaHosting${suffix}`, {
  env: { account, region },
  description: 'AWS User Group Mississauga website: S3 + CloudFront hosting',
  // Production cannot be deleted by mistake. PR stacks must stay easy to delete.
  terminationProtection: !prNumber,
  siteDir: path.join(__dirname, '..', '..', 'site'),
  // PR previews use only the *.cloudfront.net address. Only production gets the custom domain.
  domainName: prNumber ? undefined : ctx('domainName'),
  certificateArn: prNumber ? undefined : ctx('certificateArn'),
  hostedZone: !prNumber && hostedZoneId && hostedZoneName ? { id: hostedZoneId, name: hostedZoneName } : undefined,
  formsApiDomain: forms?.apiDomain,
  isEphemeral: prNumber ? true : false,
  // Passed at deploy time (-c basicAuth=user:password) from a GitHub secret. Empty = no login.
  basicAuth: ctx('basicAuth'),
  mediaBucketName: content.mediaBucketName,
});

// AWS Budgets is a global service; the stack lives in us-east-1 alongside other account-wide billing settings.
const alertEmail = ctx('alertEmail');
// Not made for PR previews: one budget per account is enough.
if (alertEmail && !prNumber) {
  new BudgetStack(app, 'AwsMississaugaBudget', {
    env: { account, region: 'us-east-1' },
    description: 'AWS User Group Mississauga: monthly cost budget and email alerts',
    alertEmail,
    monthlyBudgetUsd: Number(ctx('monthlyBudgetUsd') ?? '20'),
    terminationProtection: true
  });
}


const githubRepo = ctx('githubRepo');

if (githubRepo && !prNumber) {
  new GitHubDeployStack(app, 'AwsMississaugaGitHubDeploy', {
    env: { account, region },
    description: 'AWS User Group Mississauga: GitHub Actions deploy role (OIDC, no stored keys)',
    githubRepo,
    existingProviderArn: ctx('githubOidcProviderArn'),
    terminationProtection: true
  });
}

Tags.of(app).add('project', 'aws-mississauga-website');