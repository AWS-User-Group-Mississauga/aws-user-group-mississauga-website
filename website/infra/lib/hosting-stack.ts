import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { buildIndexHtml, validateContent } from './site-build';

export interface HostingStackProps extends StackProps {
  /** Folder holding index.html and assets/. */
  siteDir: string;
  /** Custom domain, e.g. www.example.com. Needs certificateArn too. */
  domainName?: string;
  /** ACM certificate for domainName. CloudFront requires it to be in us-east-1. */
  certificateArn?: string;
  /** Route 53 zone to create the domain's alias records in. Optional: without it, add a DNS record yourself. */
  hostedZone?: { id: string; name: string };
  /** API Gateway domain from FormsStack. When set, /api/* goes there and the site's forms send for real. */
  formsApiDomain?: string;
  /** From ContentStack: the S3 bucket holding uploaded pictures, served at /media/*. */
  mediaBucketName?: string;
  /** if its a test PR stack or prod stack */
  isEphemeral: boolean
  /** "user:password". When set, the site asks for this login (until release). Never commit the real value. */
  basicAuth?: string;
}

/** Private S3 bucket served only through CloudFront over HTTPS. */
export class HostingStack extends Stack {
  constructor(scope: Construct, id: string, props: HostingStackProps) {
    super(scope, id, props);

    validateContent(props.siteDir);

    if (props.domainName && !props.certificateArn) {
      throw new Error('domainName is set but certificateArn is empty. Request a certificate in us-east-1 first (see README).');
    }

    const bucket = new s3.Bucket(this, 'SiteBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: props.isEphemeral ? false : true,
      removalPolicy: props.isEphemeral? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
      autoDeleteObjects: props.isEphemeral ? true : false,
      lifecycleRules: [{ noncurrentVersionExpiration: Duration.days(30) }],
    });
    
    const certificate = (props.certificateArn && !props.isEphemeral)
      ? acm.Certificate.fromCertificateArn(this, 'SiteCertificate', props.certificateArn)
      : undefined;

    // Login gate until release: a small function checks every request before the cache.
    let loginGate: cloudfront.Function | undefined;
    if (props.basicAuth) {
      if (!props.basicAuth.includes(':')) {
        throw new Error('basicAuth must look like "user:password".');
      }
      const expected = 'Basic ' + Buffer.from(props.basicAuth).toString('base64');
      loginGate = new cloudfront.Function(this, 'LoginGate', {
        runtime: cloudfront.FunctionRuntime.JS_2_0,
        comment: 'Asks for a username and password until the site is released',
        code: cloudfront.FunctionCode.fromInline(`
          function handler(event) {
            var auth = event.request.headers.authorization;
            if (auth && auth.value === ${JSON.stringify(expected)}) {
              return event.request;
            }
            return {
              statusCode: 401,
              statusDescription: 'Unauthorized',
              headers: { 'www-authenticate': { value: 'Basic realm="AWS MUG"' } },
            };
          }`),
      });
    }

    const contentBehaviors: Record<string, cloudfront.BehaviorOptions> = {};
    if (props.mediaBucketName) {
      // Uploaded pictures. The bucket's own policy lets CloudFront read media/*.
      const mediaBucket = s3.Bucket.fromBucketAttributes(this, 'MediaBucket', { bucketName: props.mediaBucketName, region: this.region });
      contentBehaviors['/media/*'] = {
        origin: origins.S3BucketOrigin.withOriginAccessControl(mediaBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
        compress: true,
      };
    }

    const distribution = new cloudfront.Distribution(this, 'SiteDistribution', {
      comment: 'AWS User Group Mississauga website',
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
        compress: true,
        functionAssociations: loginGate
          ? [{ function: loginGate, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }]
          : undefined,
      },
      // Forms post to /api/submit on the site's own domain, so no cross-site (CORS) setup is needed.
      // More specific paths first: CloudFront uses the first pattern that matches.
      additionalBehaviors: {
        ...contentBehaviors,
        ...(props.formsApiDomain ? { '/api/*': {
          origin: new origins.HttpOrigin(props.formsApiDomain),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
        } } : {}),
      },
      // PR stacks have no certificate, so they must not use the custom domain.
      domainNames: props.domainName && !props.isEphemeral ? [props.domainName, `*.${props.domainName}`] : undefined,
      certificate,
      // Only applies with a custom certificate; the default *.cloudfront.net certificate has a fixed policy.
      minimumProtocolVersion: certificate ? cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021 : undefined,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      // North America and Europe edge locations: the cheapest tier, and where our visitors are.
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      // One-page site: send unknown paths back to the home page.
      errorResponses: [
        { httpStatus: 403, responseHttpStatus: 404, responsePagePath: '/index.html', ttl: Duration.minutes(5) },
        { httpStatus: 404, responseHttpStatus: 404, responsePagePath: '/index.html', ttl: Duration.minutes(5) },
      ],
    });

    new s3deploy.BucketDeployment(this, 'DeploySite', {
      destinationBucket: bucket,
      sources: [
        s3deploy.Source.asset(props.siteDir, { exclude: ['index.html', '.DS_Store'] }),
        s3deploy.Source.data('index.html', buildIndexHtml(props.siteDir, { formsEndpoint: props.formsApiDomain ? '/api/submit' : undefined })),
      ],
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=300')],
      prune: true,
      distribution,
      distributionPaths: ['/*'],
      memoryLimit: 512,
    });

    if (props.domainName && props.hostedZone && !props.isEphemeral) {
      const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
        hostedZoneId: props.hostedZone.id,
        zoneName: props.hostedZone.name,
      });
      const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution));

      new route53.ARecord(this, 'SiteAliasA', { zone, recordName: props.domainName, target });
      new route53.AaaaRecord(this, 'SiteAliasAAAA', { zone, recordName: props.domainName, target });
      new route53.ARecord(this, 'wwwAliasA', { zone, recordName: 'www', target });
      new route53.AaaaRecord(this, 'wwwAliasAAAA', { zone, recordName: 'www', target });
    }

    new CfnOutput(this, 'SiteUrl', {
      value: `https://${props.domainName ?? distribution.distributionDomainName}`,
      description: 'Open this to see the live website',
    });
    new CfnOutput(this, 'CloudFrontDomain', {
      value: distribution.distributionDomainName,
      description: 'Point your DNS record here if you are not using Route 53',
    });
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new CfnOutput(this, 'BucketName', { value: bucket.bucketName });
  }
}
