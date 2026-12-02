# Volunteer Portal --- Data Model and Table Design

## 1. Purpose

This document captures the data-modelling decisions discussed for the
volunteer portal, including the proposed entities, their relationships,
and the reasoning behind keeping related records separate.

The design is intended to support two application user types:

-   **Organizer** --- manages tasks, assigns volunteers, manages events,
    and records attendance.
-   **Volunteer** --- views assigned tasks, updates task status, RSVPs
    to events, and checks in.

The proposed model uses DynamoDB. The structures below describe the
**logical entities and their attributes**. They do not yet prescribe the
final physical DynamoDB key/index design. Partition keys, sort keys, and
secondary indexes must be finalized against the access patterns in
Section 8.

## 2. Core design decisions

1.  Use Cognito to authenticate users.
2.  Map the Cognito `sub` claim to the application user
    identifier.
3.  Store application-specific user information, such as system role,
    skills, and active status, in the application database.
4.  Keep users, tasks, events, and event participation as separate
    logical entities because they have independent lifecycles and are
    queried in different ways.
5.  Store events in DynamoDB and make the **Events table the source of
    truth for event data**. 
> The existing `SiteContent` table should not remain the authoritative store for event details.
6.  Keep a person's application role separate from their event-specific
    responsibility.
7.  Treat activity history and task comments as different concepts.

## 3. Proposed logical tables

The following table is the recommended logical schema. The names are
proposed and can be adjusted to match the project's naming conventions.

### 3.1 Summary

| Logical table | Purpose | Main relationship |
| --- | --- | --- |
| `Users` | Application profile, system role, skills, and active status | One person can be assigned many tasks and participate in many events |
| `Tasks` | Work items created by organizers and assigned to volunteers | References a person and optionally an event |
| `Events` | Authoritative event details displayed by the website and portal | One event can have many registrations and tasks |
| `EventRegistrations` | Per-person RSVP, attendance, and event-specific role | Connects one person to one event |
| `ActivityLogs` | Audit/history of actions performed in the application | References the actor and affected item |

These are **logical entities**, not a decision to create exactly six
physical DynamoDB tables. A straightforward MVP may use separate
DynamoDB tables for clarity. A single-table design is also possible, but
should only be selected after the access patterns and key design are
understood.

### 3.2 `Users`

Stores the portal's application profile for each Cognito identity.

| Attribute | Example | Description |
| --- | --- | --- |
| `userId` | UUID v4 | Stable identifier for the user; use as the logical primary identifier |
| `cognitoSub` | Cognito `sub` | Identifier to map to AWS Cognito |
| `name` | `John Smith` | Display name |
| `email` | `john@example.com` | Contact email; do not use as the stable identifier because it can change |
| `systemRole` | `volunteer` | Application-level role: `organizer` or `volunteer` |
| `skills` | `["registration", "first-aid"]` | Skills that may help organizers assign tasks |
| `active` | `true` | Whether the person is currently allowed to use the portal |
| `createdAt` | ISO 8601 timestamp | When the application profile was created |
| `updatedAt` | ISO 8601 timestamp | When the application profile was last updated |

Example:

``` json
{
  "userId": "550e8400-e29b-41d4-a716-446655440000",
  "cognitoSub": "abc123-cognito-sub",
  "name": "John Smith",
  "email": "john@example.com",
  "systemRole": "volunteer",
  "skills": ["registration", "first-aid"],
  "active": true,
  "createdAt": "2026-11-30T10:00:00Z",
  "updatedAt": "2026-11-30T10:00:00Z"
}
```

**Why this design?**

-   Cognito owns authentication and identity credentials; However, as we move from MVP to support multiple users, if we ever intend to update the client identity and Identity Pool then it could result in changed cognitoSub, Thus mapping userId to CognitoSub saves us from easier migration in future and the
    application database owns portal-specific profile information.
-   The Cognito `sub` is stable and is a better identifier than email.
-   Keeping the profile separate allows the application to manage roles,
    skills, and active status without treating Cognito as the
    application database.
-   A person may have one system role while taking on different
    responsibilities at different events.

`systemRole` describes what the person can do across the application. It
should not store event-specific labels such as "Registration
Coordinator" or "Stage Assistant".

### 3.3 `Tasks`

Stores tasks created by organizers and assigned to volunteers.

| Attribute | Example | Description |
| --- | --- | --- |
| `taskId` | `T001` | Unique task identifier |
| `title` | `Manage event registration` | Short task title |
| `description` | `Check in attendees` | Task details |
| `status` | `pending` | Current task state; define allowed values in the API contract |
| `assignedTo` | Cognito `sub` | Person currently responsible for the task |
| `eventId` | `E001` | Related event; optional if tasks can exist independently of events |
| `dueDate` | `2026-12-15` | Task deadline |
| `createdBy` | Organizer's Cognito `sub` | Person who created the task |
| `createdAt` | ISO 8601 timestamp | Creation time |
| `updatedAt` | ISO 8601 timestamp | Last update time |

Example:

``` json
{
  "taskId": "T001",
  "title": "Manage event registration",
  "description": "Check in attendees",
  "status": "pending",
  "assignedTo": "VOLUNTEER_COGNITO_SUB",
  "eventId": "E001",
  "dueDate": "2026-12-15",
  "createdBy": "ORGANIZER_COGNITO_SUB",
  "createdAt": "2026-11-30T10:00:00Z",
  "updatedAt": "2026-11-30T10:00:00Z"
}
```

**Why keep tasks separate from people?**

-   A task can be reassigned by changing `assignedTo`; the task does not
    need to be moved or copied.
-   Tasks have their own lifecycle and status.
-   Organizers need to query tasks across all volunteers.
-   Volunteers need to retrieve only tasks assigned to them.
-   Keeping tasks separate avoids an ever-growing embedded task list in
    a person profile.

The `assignedTo` and `createdBy` values are references to people, not
embedded copies of their profiles. The backend should validate that the
referenced user exists, is active, and is eligible for the operation.

### 3.4 `Events` --- authoritative source of truth

Stores event information that organizers can create and edit.

| Attribute | Example | Description |
| --- | --- | --- |
| `eventId` | `E001` | Unique event identifier |
| `title` | `Community Fundraiser` | Event name |
| `description` | `Annual community fundraiser` | Event description |
| `date` | `2026-12-15` | Event date |
| `startTime` | `09:00` | Local event start time |
| `endTime` | `17:00` | Local event end time |
| `timeZone` | `America/Toronto` | Time zone used to interpret local event times |
| `place` | `Toronto Community Centre` | Physical venue or location |
| `onlineLink` | `https://example.com/event` | Optional online meeting or event link |
| `status` | `published` | Publication/lifecycle state, e.g. draft, published, cancelled |
| `createdBy` | Organizer's Cognito `sub` | Person who created the event |
| `createdAt` | ISO 8601 timestamp | Creation time |
| `updatedAt` | ISO 8601 timestamp | Last update time |

Example:

``` json
{
  "eventId": "E001",
  "title": "Community Fundraiser",
  "description": "Annual community fundraiser",
  "date": "2026-12-15",
  "startTime": "09:00",
  "endTime": "17:00",
  "timeZone": "America/Toronto",
  "place": "Toronto Community Centre",
  "onlineLink": null,
  "status": "published",
  "createdBy": "ORGANIZER_COGNITO_SUB",
  "createdAt": "2026-11-30T10:00:00Z",
  "updatedAt": "2026-11-30T10:00:00Z"
}
```

#### Events table must replace `SiteContent` as the source of truth

**Recommendation: event records should live in the `Events` table in
DynamoDB. The website and volunteer portal should read event information
from that table through an API.**

The reason is that events are operational data, not static website
content:

-   Organizers need to create, update, publish, and cancel events
    without requiring a code or content deployment.
-   The public website and private portal should display the same
    authoritative event details.
-   Event registrations, task assignments, and attendance records need a
    stable `eventId` to reference.
-   Keeping event details in `SiteContent` while participation and task
    records refer to a separate event record risks duplicated data and
    inconsistent updates.
-   A dedicated `Events` model makes event-specific lifecycle and
    permissions explicit.

The `SiteContent` table may continue to hold genuinely static website
content, such as general page copy or informational sections. It should
not be the authoritative store for event records.

Recommended flow:

``` text
Organizer creates or edits an event
              |
              v
        Events table
        (source of truth)
              |
       +------+------+
       |             |
       v             v
 Public website   Volunteer portal
 reads published  reads events and
 events via API    user participation
```

The public website should use a read-only endpoint that returns
published events. Organizer-only endpoints should handle event creation,
editing, publishing, and cancellation.

### 3.5 `EventRegistrations`

Stores the relationship between a person and an event, including RSVP,
attendance, and any responsibility assigned for that particular event.

| Attribute | Example | Description |
| --- | --- | --- |
| `registrationId` | `R001` | Unique registration identifier, if using a separate identifier |
| `eventId` | `E001` | Event reference |
| `userId` | Cognito `sub` | Person reference |
| `rsvp` | `yes` | RSVP response; define allowed values |
| `attendance` | `present` | Attendance state; define allowed values |
| `eventRole` | `Registration Coordinator` | Optional responsibility for this event |
| `createdAt` | ISO 8601 timestamp | Registration creation time |
| `updatedAt` | ISO 8601 timestamp | Last update time |

Example:

``` json
{
  "registrationId": "R001",
  "eventId": "E001",
  "userId": "VOLUNTEER_COGNITO_SUB",
  "rsvp": "yes",
  "attendance": "present",
  "eventRole": "Registration Coordinator",
  "createdAt": "2026-11-30T10:00:00Z",
  "updatedAt": "2026-11-30T10:00:00Z"
}
```

**Why keep registrations separate from people and events?**

A person can participate in many events, and an event can have many
participants. This is a many-to-many relationship.

The person's application role does not change from event to event. For
example, someone can remain a `volunteer` in the portal while being a
"Registration Coordinator" at one event and a "Stage Assistant" at
another.

Therefore:

-   `People.systemRole` controls application-wide permissions.
-   `EventRegistrations.eventRole` describes the person's event-specific
    responsibility.
-   RSVP and attendance belong to the person-event relationship, not to
    the global person profile.

A separate registration record also supports queries such as: - Which
events has this person RSVP'd to? - Who is attending this event? - Who
has not responded? - Who was marked present?

For the MVP, `eventRole` can be an optional string if the role is
descriptive only. If event roles later control permissions, they will
need an explicit permission model.

### 3.6 `ActivityLogs`

Stores an audit trail of meaningful actions.

| Attribute | Example | Description |
| --- | --- | --- |
| `activityId` | `A001` | Unique activity identifier |
| `who` | Cognito `sub` | User who performed the action |
| `action` | `TASK_ASSIGNED` | Machine-readable action name |
| `itemType` | `task` | Type of affected item |
| `itemId` | `T001` | Identifier of affected item |
| `createdAt` | ISO 8601 timestamp | When the action occurred |
| `details` | JSON object | Optional context about the change |

Example:

``` json
{
  "activityId": "A001",
  "who": "ORGANIZER_COGNITO_SUB",
  "action": "TASK_ASSIGNED",
  "itemType": "task",
  "itemId": "T001",
  "createdAt": "2026-11-30T10:00:00Z",
  "details": {
    "assignedTo": "VOLUNTEER_COGNITO_SUB"
  }
}
```

**Why keep activity logs separate?**

Activity logs are system-generated records of actions, not user-authored
discussion. They provide traceability for events such as task creation,
reassignment, status changes, event updates, and attendance changes.

For audit reliability, the backend should generate these records rather
than trusting clients to submit them. Consider restricting update/delete
access to the log records and defining a retention policy.


## 4. Why not embed everything in one record?

The model deliberately keeps the main entities separate instead of
embedding all tasks in a person record or all participants in an event
record.

This is based on the expected access patterns and lifecycle of the data:

| Design consideration | Reason for separate logical entities |
| --- | --- |
| Task reassignment | Update the task's `assignedTo` reference without rewriting a person profile |
| Organizer task dashboard | Query tasks across all volunteers |
| Volunteer task dashboard | Query tasks assigned to a specific person |
| Event participation | Represent the many-to-many relationship between people and events |
| Event-specific responsibilities | Store a different responsibility for each person-event relationship |
| Event updates | Update event information once and have website/portal consumers read the same record |
| Activity history | Preserve an independent history of actions |
| Comments | Allow task discussion to grow independently of the task record |

References such as `assignedTo`, `createdBy`, `eventId`, and `userId`
are logical relationships. DynamoDB does not automatically enforce
foreign-key constraints as a relational database would. The application
must validate references and handle missing or inactive records.

## 5. Cognito and application profile provisioning

Cognito and DynamoDB have separate responsibilities:

| Component | Responsibility |
| --- | --- |
| Amazon Cognito | Authentication, credentials, and identity |
| `Users` table | Application profile, system role, skills, active status |
| Backend API | Coordinates provisioning and enforces application rules |

Proposed organizer-driven user creation flow:

1.  An authorized organizer requests creation of a volunteer account.
2.  The backend creates the Cognito user (for example, using
    `AdminCreateUser`).
3.  Cognito returns or makes available the user's `sub`.
4.  The backend creates the corresponding `People` record using that
    `sub` as `userId`.
5.  The volunteer receives the account invitation or setup instructions.

There is no atomic transaction spanning Cognito and DynamoDB. The
implementation must handle partial failure: if Cognito succeeds but the
profile write fails, the backend should attempt cleanup or record the
incomplete provisioning so it can be retried safely. Provisioning should
be idempotent.

The backend should derive the caller's identity from the validated
Cognito token's `sub`, not from a user ID supplied by the client.

## 6. Role and event responsibility distinction

There are two different meanings of "role":

| Field | Scope | Example | Purpose |
| --- | --- | --- | --- |
| `People.systemRole` | Application-wide | `organizer`, `volunteer` | Determines what the person can do in the portal |
| `EventRegistrations.eventRole` | One event | `Registration Coordinator`, `Stage Assistant` | Describes the person's responsibility at that event |

Do not put event-specific responsibilities in the `People` record. They
can vary from event to event and are properties of the person's
participation in that event.

## 7. Proposed API access patterns

The API design should be driven by what the application needs to
retrieve and update.

### Tasks

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/tasks` | Organizers retrieve all relevant tasks; volunteers retrieve only their assigned tasks |
| GET | `/tasks/:id` | Retrieve an individual task, subject to authorization |
| POST | `/tasks` | Organizer creates a task |
| PUT | `/tasks/:id` | Organizer edits task details |
| PATCH | `/tasks/:id` | Organizer updates permitted fields; volunteer updates only allowed fields such as their own task status |
| DELETE | `/tasks/:id` | Organizer deletes or, preferably, archives a task |

The backend must validate allowed fields for each role. A volunteer must
not be able to change `assignedTo`, `createdBy`, or other
organizer-controlled fields by sending a crafted request.

### Users

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/me` | Retrieve the authenticated user's application profile |

The backend identifies the user from the validated Cognito `sub`.

### Events and participation

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/events` | Retrieve published events and the current user's RSVP/attendance information |
| GET | `/events/:id` | Retrieve event details |
| POST | `/events` | Organizer creates an event |
| PUT | `/events/:id` | Organizer edits an event |
| DELETE | `/events/:id` | Organizer cancels or archives an event |
| PUT | `/events/:id/rsvp` | Volunteer updates their RSVP |
| PUT | `/events/:id/check-in` | Volunteer checks in |
| GET | `/events/:id/registrations` | Organizer views event participants |
| PATCH | `/events/:id/registrations/:userId/attendance` | Organizer records or corrects attendance |

The exact check-in and attendance workflow remains a product decision.
For example, decide whether volunteer self-check-in immediately marks
them present or whether organizer confirmation is required.

## 8. DynamoDB physical design: decisions still required

The logical schema above is not yet a complete DynamoDB implementation
design.

Before creating tables and indexes, document the access patterns and map
each one to a partition key, sort key, and any required secondary index.

At minimum, validate these access patterns:

| Access pattern | Data needed |
| --- | --- |
| Retrieve a person by Cognito `sub` | `Users` |
| Retrieve all tasks for a volunteer | `Tasks` by `assignedTo` |
| Retrieve all tasks for an event | `Tasks` by `eventId` |
| Retrieve all tasks for organizer dashboard | `Tasks` across the relevant task set |
| Retrieve published upcoming events | `Events` by publication status and date |
| Retrieve a person's events and RSVP/attendance | `EventRegistrations` by `userId` |
| Retrieve all participants for an event | `EventRegistrations` by `eventId` |
| Retrieve activity for a particular item | `ActivityLogs` by `itemType` and `itemId` |
| Retrieve comments for a task | `TaskComments` by `taskId` |

DynamoDB queries are most efficient when the partition key is known.
Avoid assuming that arbitrary filtering across a table will be
efficient; a `Scan` may be acceptable for a small prototype but should
not be the default for dashboard queries.

For the initial implementation, separate tables may make the model
easier to understand and maintain. A single-table design could reduce
the number of tables and support related queries with carefully designed
keys, but it adds modelling complexity. Choose based on measured
requirements rather than adopting single-table design automatically.

Also consider: - A uniqueness strategy for email if duplicate
application profiles must be prevented. - Whether registrations should
have a composite identity such as `eventId` + `userId` to prevent
duplicate RSVP records. - Whether events and tasks should be archived
instead of hard-deleted to preserve history. - Allowed values and state
transitions for task status, RSVP, attendance, and event status. -
Time-zone handling for event dates and times. - Pagination for task,
event, registration, and activity queries.

## 9. Decisions and open questions

### Recommended decisions

-   [x] Use Cognito `sub` as the application user identifier.
-   [x] Keep application profile data separate from Cognito credentials.
-   [x] Distinguish application-wide `systemRole` from event-specific
    `eventRole`.
-   [x] Keep tasks separate from people.
-   [x] Represent event participation with a separate logical
    `EventRegistrations` entity.
-   [x] Make DynamoDB's `Events` table the source of truth for event
    data.
-   [x] Keep `SiteContent` for static website content, not authoritative
    event records.
-   [x] Separate system-generated activity logs from user-generated task
    comments.

### Questions to resolve before or during MVP implementation

-   [ ] What exact task statuses and permitted transitions are required?
-   [ ] Can volunteers check themselves in, and does that immediately
    mark attendance as present?
-   [ ] Are task comments required for the MVP?
-   [ ] Can event-specific roles affect permissions, or are they
    descriptive only?
-   [ ] Should event deletion be replaced by cancellation/archiving?
-   [ ] What are the final DynamoDB partition keys, sort keys, and
    secondary indexes?
-   [ ] How should public event reads expose only published events?
-   [ ] What should happen when Cognito user creation succeeds but the
    `People` record creation fails?

## 10. Summary

The proposed model separates information according to its purpose and
lifecycle:

-   `Users` represents who a person is in the application and their
    application-wide role.
-   `Tasks` represents work, assignment, and task status.
-   `Events` represents the authoritative event details.
-   `EventRegistrations` represents each person's RSVP, attendance, and
    event-specific responsibility.
-   `ActivityLogs` records system actions.
-   `TaskComments` optionally stores user-generated notes on tasks.

The most important source-of-truth decision is that **the DynamoDB
`Events` table should own event data**. Both the public website and
private volunteer portal should retrieve event information from this
source through APIs. `SiteContent` can continue to serve static website
content, but event details should not be maintained there separately.

This is a logical data model and design rationale. Final DynamoDB
key/index definitions should follow once the application's read/write
access patterns have been confirmed.
