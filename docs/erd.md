# HfxStart database (ERD)

Full entity-relationship diagram for all four major sections as defined in the PRD. Integer ids, MariaDB 10.11 (confirmed). Draft for team review.

- Section 1 = accounts, onboarding and the checklist (Wave 1 in the PRD)
- Section 2 = guides, visit pack, emergency numbers (Wave 2)
- Section 3 = notifications, feedback and admin (Wave 3)
- Section 4 = the assistant (Wave 4)

Each section has its own diagram so it stays readable. A box that shows only `id` is a table already drawn in an earlier section; it appears again only to show the connection.

## Section 1: accounts, onboarding and the checklist

```mermaid
erDiagram
    users ||--o| student_profiles : "has one"
    users ||--o{ email_tokens : "gets"
    users ||--o{ refresh_tokens : "signed in as"
    schools ||--o{ student_profiles : "attended by"
    users ||--o{ student_task_states : "tracks"
    tasks ||--o{ student_task_states : "tracked as"
    tasks ||--o{ task_schools : "applies to"
    schools ||--o{ task_schools : "has"
    tasks ||--o{ task_dependencies : "needs"
    tasks ||--o{ task_dependencies : "unlocks"
    places ||--o{ tasks : "used by"
    places ||--o{ place_schools : "serves"
    schools ||--o{ place_schools : "served by"

    users {
        int id PK
        string email UK
        string password_hash
        string google_sub UK
        datetime email_verified_at
        string display_name
        boolean is_admin
        datetime created_at
    }
    email_tokens {
        int id PK
        int user_id FK
        string token_hash UK
        string purpose "verify or reset"
        datetime expires_at
        datetime used_at
    }
    login_attempts {
        int id PK
        string email "no FK on purpose"
        string ip
        datetime attempted_at
        boolean succeeded
    }
    refresh_tokens {
        int id PK
        int user_id FK
        string token_hash UK
        boolean remember_me
        datetime expires_at
        datetime revoked_at
        datetime created_at
    }
    schools {
        int id PK
        string name
        string short_name UK
        string city
        string website
        boolean includes_transit_pass
        boolean is_active
    }
    student_profiles {
        int id PK
        int user_id FK, UK
        int school_id FK "null until answered"
        string program
        date arrival_date
        string home_country
        boolean is_international
        string onboarding_step "screen to resume on"
        datetime onboarding_completed_at
        text address_encrypted "Fernet ciphertext, optional (#15)"
        datetime created_at
        datetime updated_at
    }
    places {
        int id PK
        string slug UK "seed key"
        string name
        string type
        string address
        json operating_hours
        json holiday_closures
        string phone
        string website
        int typical_wait_minutes
        datetime last_verified_at
        boolean is_active
    }
    place_schools {
        int place_id PK, FK
        int school_id PK, FK
    }
    tasks {
        int id PK
        string slug UK
        string title
        text short_description
        text full_description
        string category
        string priority_group
        int estimated_time_minutes
        boolean is_international_only
        boolean is_application "allows Applied (#21)"
        int place_id FK
        string deadline_type
        int deadline_days_offset
        date fixed_deadline_date
        json required_documents
        json official_links "label + url, up to 6"
        string source_url
        datetime last_verified_at "null = not verified yet"
        boolean is_active
        int created_by FK
        int updated_by FK
        datetime created_at
        datetime updated_at
    }
    task_schools {
        int task_id PK, FK
        int school_id PK, FK
    }
    task_dependencies {
        int task_id PK, FK
        int depends_on_task_id PK, FK
    }
    student_task_states {
        int id PK
        int user_id FK
        int task_id FK "empty for personal tasks; unique with user_id"
        boolean is_personal
        string custom_title "personal tasks"
        date due_date "personal tasks; library dates are computed"
        text notes
        string status
        datetime completed_at "set on Done, cleared on undo"
        datetime created_at
        datetime updated_at
    }
```

## Section 2: guides, visit pack and emergency numbers

```mermaid
erDiagram
    tasks ||--o{ guided_applications : "guided by"
    guided_applications ||--o{ guide_steps : "made of"
    users ||--o{ student_guide_progress : "progresses"
    guided_applications ||--o{ student_guide_progress : "followed in"
    users ||--o{ user_document_ticks : "ticks"
    tasks ||--o{ user_document_ticks : "lists documents"
    schools ||--o{ emergency_contacts : "has numbers"
    users |o--o{ consulates : "last saved"
    users |o--o{ emergency_contacts : "last saved"

    users {
        int id PK
    }
    tasks {
        int id PK
    }
    schools {
        int id PK
    }
    guided_applications {
        int id PK
        string slug UK "seed key (#23)"
        int task_id FK,UK "one guide per task"
        string title
        string back_label
        string finished_message
        string finished_title
        json finished_body
        int version
        boolean is_active
    }
    guide_steps {
        int id PK
        int guide_id FK
        int step_number
        string step_key "API step id, unique per guide"
        string step_type "info, question, checklist, link_out"
        json content_payload "options carry pause / goTo / finish"
    }
    student_guide_progress {
        int id PK
        int user_id FK
        int guide_id FK "unique with user_id"
        string current_step "a step_key"
        json responses "option values only, never a SIN"
        string status "in_progress, paused, completed"
    }
    user_document_ticks {
        int id PK
        int user_id FK
        int task_id FK
        string document_name
        datetime ticked_at
    }
    emergency_contacts {
        int id PK
        string slug UK "seed key"
        int school_id FK "empty = all schools (#151)"
        string section "emergency, campus_security, mental_health, health, police"
        string name
        string phone
        int sort_order
        datetime last_verified_at "set when an admin adds it or picks Save & Mark Verified"
        boolean is_active
        datetime updated_at "last admin save (A10); the seed skips the row once set"
        int updated_by FK "admin who saved it"
    }
    consulates {
        int id PK
        string country_code "matches home_country, no FK"
        string country_name
        string office_name
        string city
        string address
        string phone
        string email
        string official_url
        datetime last_verified_at "set when an admin adds it or picks Save & mark verified"
        boolean is_active
        datetime updated_at "last admin save (A4); the seed skips the row once set"
        int updated_by FK "admin who saved it"
    }
```

## Section 3: notifications, feedback and admin

```mermaid
erDiagram
    users ||--o| notification_settings : "chooses"
    users ||--o{ reminder_log : "emailed"
    tasks ||--o{ reminder_log : "reminded about"
    student_task_states ||--o{ reminder_log : "personal task reminded about"
    users ||--o{ weekly_summary_log : "summarised"
    schools ||--o{ organisations : "has"
    organisations ||--o{ organisation_invites : "invites"
    users ||--o{ task_feedback : "rates"
    tasks ||--o{ task_feedback : "rated in"
    users ||--o{ problem_reports : "reports"
    tasks ||--o{ problem_reports : "reported on"
    users |o--o{ problem_reports : "handles"
    users ||--o{ audit_log : "acts in"

    users {
        int id PK
    }
    tasks {
        int id PK
    }
    schools {
        int id PK
    }
    student_task_states {
        int id PK
    }
    notification_settings {
        int user_id PK, FK
        boolean deadline_reminders
        boolean next_step_emails
        boolean weekly_summary
        string unsubscribe_token UK
        datetime updated_at
    }
    reminder_log {
        int id PK
        int user_id FK
        int task_id FK "library task, or null"
        int personal_task_id FK "personal task, or null"
        int days_before "7, 3 or 1"
        date due_date
        datetime sent_at
    }
    weekly_summary_log {
        int id PK
        int user_id FK "UK with week_of"
        date week_of "the Monday, Halifax time"
        datetime sent_at
    }
    organisations {
        int id PK
        string name
        string type
        int school_id FK
        boolean is_verified
    }
    organisation_invites {
        int id PK
        int organisation_id FK
        string email
        string token_hash UK
        datetime expires_at
        datetime accepted_at
    }
    task_feedback {
        int id PK
        int user_id FK
        int task_id FK
        boolean is_helpful
        string comment "500 chars"
        datetime created_at
        datetime updated_at
    }
    problem_reports {
        int id PK
        int user_id FK
        int task_id FK
        string reason "wrong_information|scam|spam|harassment|other"
        string comment "1000 chars"
        string status "open|resolved|dismissed"
        string action_taken "resolved|dismissed|hidden"
        int handled_by FK
        datetime resolved_at
        datetime created_at
        datetime updated_at
    }
    app_settings {
        string setting_key PK "e.g. assistant_daily_limit (#52)"
        string value "text; each reader parses its own key"
        int updated_by FK "admin, null if deleted"
        datetime updated_at
    }
    audit_log {
        int id PK
        int user_id FK
        string entity_type
        int entity_id
        string action
        json diff
        datetime created_at
    }
```

## Section 4: the assistant

`conversations` and `messages` are built as drawn (#170). A student's current conversation is
their newest one (index on `conversations (user_id, id)`); "New conversation" adds a row and keeps
the old ones. The API calls `messages.content` `text`. `sources` holds
`[{type: task | place, id, label}]`, always `[]` for the student's own messages. A question holding
a SIN is refused, so no SIN is ever stored. `assistant_unanswered_log` (#189) has no user column
on purpose: admins see what was asked and by which type of student, never who asked.

```mermaid
erDiagram
    users ||--o{ conversations : "asks in"
    conversations ||--o{ messages : "contains"
    users ||--o{ assistant_daily_usage : "counted in"

    users {
        int id PK
    }
    conversations {
        int id PK
        int user_id FK
        datetime created_at
    }
    messages {
        int id PK
        int conversation_id FK
        string role
        text content
        json sources
        datetime created_at
    }
    assistant_daily_usage {
        int id PK
        int user_id FK "UK with usage_date"
        date usage_date "Halifax day"
        int question_count
        decimal estimated_cost "planned (#52 admin numbers), not built yet"
    }
    assistant_unanswered_log {
        int id PK
        text question_text "first wording asked (#189)"
        string normalized_query "UK with student_type"
        string student_type "international, domestic or unknown"
        int occurrence_count
        datetime last_asked_at
        boolean is_addressed "asking again sets it back to false"
    }
    knowledge_chunks {
        int id PK
        string source_type
        int source_id
        text content
        json embedding
        boolean is_active
        datetime updated_at
    }
```

## Open questions for the team

- `organisations`: I used only the fields the PRD gave so far; the four fields from story #50 still need to be confirmed.
- `student_task_states` points at the user, not the profile (the tech spec uses the profile). Simpler queries; confirm.
- Places hold the office details; tasks only reference a place (PRD finding N5).
