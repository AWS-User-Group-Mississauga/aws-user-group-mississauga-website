## Authentication and Authorization Strategy

### Decision

The application will use Amazon Cognito User Pools for identity management and API Gateway's built-in Cognito/JWT authorizer for request authentication.

Cognito User Pool Groups will represent the application's global roles:

- `organizer`
- `volunteer`

For the MVP, organizers will onboard users to Cognito. Self-registration
will be disabled, so users must be created or invited by an organizer
before they can access the portal.

API Gateway will validate incoming JWTs before forwarding requests to the associated Lambda functions. The validated identity and group claims will be available to the Lambda functions through the API Gateway request context.

Business Lambda functions will remain responsible for role-based access control (RBAC) and resource-level authorization.

### Why this approach?

A custom Lambda authorizer was initially considered to provide greater control over token extraction, validation and authorization.

However, implementing custom token validation would introduce additional development and maintenance responsibilities that are not essential for the MVP.

Using API Gateway's built-in authorizer delegates token validation to AWS while retaining application-specific authorization logic within the business layer.

### Trade-offs

**Advantages**
- Less custom authentication code to develop and maintain.
- Leverages AWS-managed JWT validation.
- Keeps authentication separate from business authorization.
- Cognito User Pool Groups provide a centralized mechanism for assigning global application roles.

**Limitations**
- Less flexibility over the authentication process at the API Gateway layer.
- Group membership changes may not be reflected in already-issued JWTs.
- Resource-level authorization still needs to be implemented and maintained within Lambda functions.
- Cookie-based authentication requiring HttpOnly cookies would need additional integration work.

### Authorization responsibilities

| Component | Responsibility |
|---|---|
| Amazon Cognito | Identity management, authentication and role/group assignment |
| API Gateway | JWT validation and authentication enforcement |
| AWS Lambda | RBAC and resource-level authorization |
| Amazon DynamoDB | User profiles, resource ownership and application data |

This approach prioritizes delivery speed and reduces unnecessary custom infrastructure while preserving the ability to introduce more sophisticated authorization mechanisms as the application evolves.


## Role-Based Access Control (RBAC)

An initial permission matrix could look like this:

| Operation | Organizer | Volunteer |
|---|---|---|
| View all tasks | Allow | Deny |
| View tasks assigned to them | Allow | Allow |
| Create tasks | Allow | Deny |
| Edit task details and assignments | Allow | Deny |
| Update the status of an assigned task | Allow | Allow |
| Delete or archive tasks | Allow | Deny |
| Create and edit events | Allow | Deny |
| RSVP to an event | Allow | Allow |
| Check in to an event | Allow | Allow |
| Mark another participant's attendance | Allow | Deny |
| View own profile | Allow | Allow |

This matrix is a starting point. Confirm the exact rules with the
product requirements before implementation.

Example role check:

``` javascript
if (user.systemRole !== "organizer") {
  return forbidden();
}
```


## Resource-level authorization

Resource-level authorization answers:

> Is this user allowed to perform this operation on this particular
> resource?

A role check alone is not sufficient when users have access only to
resources associated with them.

For example:

-   John and Sarah are both volunteers.
-   Task `T001` is assigned to John.
-   Task `T002` is assigned to Sarah.

Both volunteers may update the status of their own tasks, but Sarah must
not be able to update John's task.

Example:

``` javascript
if (
  user.systemRole === "volunteer" &&
  task.assignedTo !== user.userId
) {
  return forbidden();
}
```

Resource-level checks can also apply to event registrations, comments,
and other user-specific records.

## Combining the checks

For a volunteer updating a task, the backend should verify:

1.  The request is authenticated.
2.  The application user exists and is active.
3.  The user's role permits task-status updates.
4.  The task exists.
5.  The task is assigned to that volunteer.
6.  The requested update contains only fields the volunteer is allowed
    to change.

Only then should the backend perform the update.

For an organizer, the role may permit broader task management, but the
backend should still validate that the requested resource exists and
that the operation is valid.

### Example authorization outcomes

| User | Role | Task assignee | Requested operation | Result |
|---|---|---|---|---|
| John | Volunteer | John | Update task status | Allow |
| Sarah | Volunteer | John | Update task status | Deny |
| John | Volunteer | John | Reassign task | Deny |
| Alice | Organizer | John | Reassign task | Allow |