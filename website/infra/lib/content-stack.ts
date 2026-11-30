import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';

/**
 * Storage for website content and pictures. No API or login here: the admin portal is built separately
 * and reads/writes these directly.
 *
 * SiteContent table (DynamoDB)
 *   section (partition key)  organizers | speakers | builders | events | sponsors | gallery
 *   id      (sort key)       e.g. "bedrock" for an event, "priya-shah" for a builder
 *   order                    number, lower shows first
 *   item                     map with the same fields as that section in site/content.json
 *                            (photo / logo / src hold a picture path such as "media/gallery/2026-11/abc.jpg")
 *   updatedAt, updatedBy     who changed it last
 *
 * Media bucket (S3)
 *   The pictures themselves, under media/<section>/<yyyy-mm>/<file>. DynamoDB items are capped at 400 KB,
 *   so the table stores the path and S3 stores the file. CloudFront serves them at https://<site>/media/...
 */
export interface ContentStackProps extends StackProps {
  /** If it is a test PR stack (deleted with the PR) or the production stack. */
  isEphemeral: boolean;
}

export class ContentStack extends Stack {
  readonly mediaBucketName: string;

  constructor(scope: Construct, id: string, props: ContentStackProps) {
    super(scope, id, props);

    const table = new dynamodb.TableV2(this, 'SiteContent', {
      partitionKey: { name: 'section', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billing: dynamodb.Billing.onDemand(),
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: props.isEphemeral ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
    });

    const media = new s3.Bucket(this, 'MediaBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: !props.isEphemeral,
      removalPolicy: props.isEphemeral ? RemovalPolicy.DESTROY : RemovalPolicy.RETAIN,
      autoDeleteObjects: props.isEphemeral,
      lifecycleRules: [{ noncurrentVersionExpiration: Duration.days(30), abortIncompleteMultipartUploadAfter: Duration.days(1) }],
    });
    // CloudFront (any distribution in this account) may read the pictures. Set here rather than in the
    // hosting stack so the two stacks don't depend on each other in a loop.
    media.addToResourcePolicy(new iam.PolicyStatement({
      actions: ['s3:GetObject'],
      resources: [media.arnForObjects('media/*')],
      principals: [new iam.ServicePrincipal('cloudfront.amazonaws.com')],
      conditions: { ArnLike: { 'AWS:SourceArn': `arn:${this.partition}:cloudfront::${this.account}:distribution/*` } },
    }));

    this.mediaBucketName = media.bucketName;

    new CfnOutput(this, 'ContentTable', { value: table.tableName });
    new CfnOutput(this, 'ContentTableArn', { value: table.tableArn });
    new CfnOutput(this, 'MediaBucketName', { value: media.bucketName });
  }
}
