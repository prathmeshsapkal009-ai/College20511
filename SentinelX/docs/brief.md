# SentinelX AI – Adaptive Financial Crime Intelligence

## 1. Project Overview

Build a modern, professional, responsive and interactive financial crime intelligence platform named **SentinelX AI**, developed by team **The Outliers** for WCE Hackathon 2027.

**Tagline:** Detect. Connect. Investigate. Adapt.

The platform should help financial institutions detect suspicious transactions, investigate connected financial entities, monitor changing transaction behaviour, explain machine learning predictions and collect human investigation feedback for future model improvement.

The application should resemble a professional enterprise-level banking fraud investigation and financial intelligence platform rather than a generic student project dashboard.

## 2. Technology Stack

- Frontend: React.js, TypeScript, Vite
- Styling: Tailwind CSS
- UI Components: shadcn/ui
- Icons: Lucide React
- Data Visualization: Recharts
- Interactive Graph Visualization: React Flow
- Monitoring Dashboard: Grafana
- Metrics Collection: Prometheus
- Backend: Python, FastAPI
- Database: PostgreSQL, Supabase
- Machine Learning: Scikit-learn, Random Forest
- Data Processing: Pandas, NumPy
- Graph Intelligence: NetworkX
- Drift Detection: SciPy
- Explainable AI: SHAP
- Generative AI: Gemini API

## 3. UI/UX Design Requirements

Create a premium enterprise fintech and cybersecurity dashboard.

### Design theme

- Dark mode as the default theme.
- Light mode toggle.
- Deep navy and charcoal backgrounds.
- Electric blue and cyan primary accents.
- Red for high-risk transactions.
- Amber for warnings and medium-risk transactions.
- Green for legitimate transactions and healthy system status.
- Professional typography using Inter.
- Clean cards with subtle borders.
- Minimal animations and smooth page transitions.
- Consistent spacing and visual hierarchy.
- Responsive desktop, tablet and mobile layouts.
- Avoid excessive gradients, decorative animations and unnecessary illustrations.

### Main layout

Create a collapsible left sidebar, top navigation bar and main dashboard workspace.

The top navigation bar should contain:

- Global search.
- Notification icon with unread count.
- System monitoring status.
- Current model version.
- Dark/light mode toggle.
- Investigator profile.
- Date and time range selector.

The sidebar should contain:

1. Overview
2. Transactions
3. Fraud Detection
4. Connected Investigation
5. Drift Monitoring
6. Explainable AI
7. AI Investigation Assistant
8. Case Management
9. Human Feedback
10. Model Performance
11. Scenario Simulator
12. Dataset Management
13. Settings

## 4. Authentication

Create a professional login page with SentinelX AI branding.

Support:

- Email and password authentication using Supabase Auth.
- Secure logout.
- Protected dashboard routes.
- Session management.
- Password reset.
- Role-based access control.

User roles:

- Administrator
- Fraud Investigator
- Risk Analyst

Administrators can manage datasets, users, models and configuration.

Investigators can inspect alerts, investigate cases and submit feedback.

Risk analysts can access analytics, drift monitoring and model performance.

## 5. Main Overview Dashboard

Create a centralized financial intelligence dashboard.

### KPI cards

Display:

- Total transactions.
- Total transaction value.
- Suspicious transactions.
- Fraud alert rate.
- High-risk transactions.
- Pending investigations.
- Active drift alerts.
- Current model recall.

Each card should display its current value, relevant percentage change and comparison period where applicable.

### Dashboard charts

Include:

- Transaction volume over time.
- Legitimate versus suspicious transaction distribution.
- Fraud alerts over time.
- Transaction risk distribution.
- Spending category distribution.
- Most frequently flagged merchants.
- Historical versus current alert rate.
- Investigation case status distribution.

### Recent alerts table

Columns:

- Transaction ID
- Customer ID
- Merchant ID
- Amount
- Category
- Transaction time
- Risk score
- Risk level
- Prediction
- Investigation status
- Action

Provide search, sorting, pagination, date filtering and risk-level filtering.

Clicking an alert should open its detailed investigation page.

## 6. Transaction Management Module

Create a complete transaction management interface.

Features:

- Upload CSV datasets.
- Preview dataset records.
- Validate dataset columns.
- Display missing values.
- Display duplicate record counts.
- Show data preprocessing status.
- Batch transaction prediction.
- Individual transaction prediction.
- Search and filter transactions.
- Export filtered results as CSV.

Support the BankSim dataset with the following original columns:

- step
- customer
- age
- gender
- zipcodeOri
- merchant
- zipMerchant
- category
- amount
- fraud

Use step as the simulated day rather than inventing real timestamps.

Keep customer and merchant identifiers for relationship mapping.

Exclude constant postal code columns from ML training when verified to contain no variation.

Keep fraud as the target label, never as a prediction input.

Display currency according to dataset metadata. Do not incorrectly label all public datasets as INR.

## 7. Fraud Detection Engine

Integrate a trained Random Forest classification model through FastAPI.

The model should classify transactions as:

- Legitimate
- Suspicious

Generate a model-derived risk score between 0 and 100.

Suggested configurable risk levels:

- Low: 0–39
- Medium: 40–69
- High: 70–89
- Critical: 90–100

Keep the classification threshold separately configurable and validate it using model evaluation.

Do not present an uncalibrated risk score as a confirmed fraud probability.

### Existing model input features

- Transaction amount.
- Transaction category.
- Customer age group, subject to suitability evaluation.
- Transaction simulation step.

### Engineered model features

Calculate additional features from available historical records:

- txn_count_1d
- txn_count_7d
- avg_amount_7d
- avg_amount_30d
- total_amount_7d
- amount_ratio
- amount_deviation
- unique_merchants_7d
- is_new_merchant
- is_new_category
- category_avg_amount
- category_txn_count
- merchant_txn_count_7d
- merchant_unique_customers_7d
- customer_degree
- merchant_degree
- days_since_last_transaction

BankSim provides day-level simulation steps. Do not calculate hourly features unless a dataset containing actual hourly timestamps is selected.

All historical features must use information available before the transaction being predicted.

### Model output

Display:

- Transaction ID.
- Predicted class.
- Risk score.
- Risk level.
- Important contributing features.
- Model version.
- Prediction timestamp.
- Investigation status.

Allow investigators to open an investigation directly from a suspicious prediction.

## 8. Connected Investigation Module

Build an interactive financial relationship investigation workspace.

Use NetworkX in the Python backend for relationship analysis and React Flow in the frontend for visualization.

### Graph entities

Support:

- Customers
- Transactions
- Merchants
- Accounts, if available
- Devices, if available
- IP addresses, if available
- Beneficiaries, if available

Do not fabricate device or account relationships for datasets that do not contain them. Clearly label any synthetic supplementary data.

### Graph visualization

Use different node shapes and colors for different entity types.

- Customer: Blue
- Merchant: Purple
- Legitimate transaction: Green
- Suspicious transaction: Red
- Device: Amber
- Account: Cyan

Include:

- Zoom in and zoom out.
- Pan and drag.
- Fit-to-screen.
- Expand connected entities.
- Highlight suspicious transactions.
- Filter entity types.
- Explore one-hop and two-hop relationships.
- Display relationship counts.
- Select nodes to view detailed information.
- Reset graph layout.

### Investigation details panel

When an investigator selects a node, display:

- Entity ID.
- Entity type.
- Total related transactions.
- Historical transaction value.
- Related customers or merchants.
- Suspicious transaction count.
- Relevant risk indicators.
- Available historical records.

### Chronological timeline

Display connected transaction events in chronological order.

Include the transaction amount, category, related entities, risk score and event time or simulation step.

Relationships and risk indicators must be treated as investigation evidence, not automatic proof of criminal activity.

## 9. Drift Monitoring Module

Create a dedicated monitoring workspace that compares historical transaction behaviour with current transaction behaviour.

For BankSim, use configurable simulation-day windows.

Default demonstration windows:

- Historical reference: Step 0–119.
- Current monitoring: Step 120–179.

### Drift metrics

Monitor:

- Average transaction amount.
- Median transaction amount.
- Transactions per day.
- Transaction amount distribution.
- Category distribution.
- Customer transaction frequency.
- Merchant activity.
- Model alert rate.
- Actual fraud rate, when labels are available.
- Model precision and recall, when labels are available.

### Drift detection techniques

Use SciPy for:

- Kolmogorov–Smirnov test for numerical distributions.
- Chi-square test for categorical distributions, when assumptions are satisfied.
- Percentage change for behavioural metrics.

Generate:

- Drift statistic.
- P-value.
- Reference window.
- Current window.
- Affected feature.
- Drift severity.
- Recommended investigation action.

Use configurable thresholds. Validate thresholds rather than claiming they are universally applicable.

### Drift dashboard

Include:

- Historical versus current distribution charts.
- Feature-level drift comparison table.
- Transaction amount trend.
- Alert rate trend.
- Category distribution comparison.
- Model performance trend.
- Drift event timeline.
- Monitoring health indicators.

Clearly distinguish data drift, changes in fraud prevalence, suspected concept drift and model performance degradation.

Do not automatically classify every behavioural change as fraud.

## 10. Grafana and Prometheus Integration

Implement an observability layer for model and backend monitoring.

FastAPI should expose Prometheus-compatible metrics through a dedicated /metrics endpoint.

Collect metrics such as:

- transactions_processed_total
- fraud_alerts_total
- fraud_alert_rate
- model_precision
- model_recall
- model_f1_score
- model_prediction_latency_seconds
- data_drift_score
- drift_detected
- average_transaction_amount
- pending_investigations
- api_requests_total
- api_errors_total
- api_request_duration_seconds

Prometheus should scrape the backend metrics periodically.

Grafana should visualize:

- Transaction processing rate.
- Fraud alert trends.
- Model performance.
- Drift statistics.
- Prediction latency.
- API health.
- System error rates.

Provide a monitoring page within the React application with a secure Grafana dashboard integration or an external Grafana dashboard link.

Do not expose customer IDs or transaction IDs as Prometheus metric labels.

Grafana and Prometheus are monitoring tools; actual drift calculations must be performed by the Python drift engine.

## 11. Explainable AI Module

Integrate SHAP with the trained Random Forest model.

For each selected transaction, display:

- Model prediction.
- Risk score.
- Top contributing features.
- Features increasing the suspicious prediction.
- Features decreasing the suspicious prediction.
- Local feature contribution visualization.
- Global feature importance.

Provide an easy-to-understand explanation for investigators.

Example:

The transaction was flagged because its amount is significantly higher than the customer's historical average, the merchant is previously unseen and recent transaction frequency has increased.

Explanations must be derived from actual feature contributions and available historical evidence.

Do not use fabricated SHAP values in live mode.

## 12. AI Investigation Assistant

Integrate the Gemini API through the FastAPI backend.

Create a chatbot-style investigation assistant with access to selected transaction evidence, computed risk indicators, connected entities and drift results.

Suggested questions:

- Why was this transaction flagged?
- Summarize this investigation.
- Which merchants are connected to this customer?
- What behavioural changes have been detected?
- Is the model performance declining?
- Generate an investigation report.
- What additional evidence should be reviewed?

The assistant should generate structured summaries containing:

- Transaction overview.
- Risk indicators.
- Connected entities.
- Historical behavioural observations.
- Available model explanations.
- Missing evidence.
- Suggested investigation steps.
- Limitations and uncertainty.

The assistant must not declare a person guilty of fraud or automatically approve or reject transactions.

Keep the Gemini API key on the backend. Never expose it in frontend code.

Send only necessary anonymized investigation information to the AI service.

## 13. Case Management Module

Allow investigators to create and manage investigation cases.

Display case details including:

- Case ID.
- Associated transaction ID.
- Risk score.
- Assigned investigator.
- Priority.
- Creation date.
- Related entities.
- Investigation evidence.
- Investigator notes.
- Case status.
- Review history.

Case statuses:

- Open
- Under Investigation
- Needs Further Review
- Resolved
- Closed

Provide a table view and a Kanban board view.

Allow case assignment, priority updates, notes and investigation report export.

## 14. Human Feedback Module

Create a human-in-the-loop investigation review mechanism.

Allow investigators to select one of the following outcomes:

- Suspicious
- Likely Legitimate
- Needs Further Review

Provide:

- Investigator remarks.
- Supporting evidence.
- Confidence level.
- Review timestamp.
- Investigator ID.
- Original model prediction.
- Original risk score.
- Confirmed fraud label, if independently verified.
- Model version.

Store feedback permanently in Supabase.

Display previous review history and pending reviews.

Keep investigator opinions separate from confirmed fraud labels.

Use verified feedback for future model evaluation and candidate retraining.

Do not automatically retrain or replace the deployed model after every review.

Require validation and administrator approval before deploying an updated model.

## 15. Model Performance Module

Create an ML performance analytics dashboard.

Display:

- Accuracy.
- Precision.
- Recall.
- F1-score.
- ROC-AUC.
- PR-AUC or average precision.
- False positive rate.
- False negative rate.
- Confusion matrix.
- Precision-recall curve.
- ROC curve.
- Feature importance.
- Training dataset size.
- Testing dataset size.
- Model version.
- Last training date.

Compare historical and current performance when confirmed labels are available.

Use chronological train-validation-test splitting.

Handle class imbalance using appropriate training techniques such as class weighting.

Do not use test data for model tuning.

Do not display invented performance metrics as actual results.

## 16. Fraud Scenario Simulator

Create an interactive scenario simulation module as the signature innovation of SentinelX AI.

Provide three primary scenarios:

### Scenario 1: Normal Banking Activity

Replay an unchanged transaction batch.

Display baseline transaction behaviour, model predictions and monitoring results.

### Scenario 2: Seasonal Spending Change

Generate a controlled synthetic increase in legitimate transaction amounts or spending activity.

Display the resulting changes in feature distributions, alert rates and drift statistics.

Explain that legitimate seasonal activity may cause data drift without an increase in fraud.

### Scenario 3: Emerging Suspicious Activity

Replay or inject clearly labelled synthetic suspicious transaction patterns.

Display fraud alerts, connected entity relationships, risk scores and drift monitoring results.

### Simulator controls

- Select scenario.
- Configure transaction batch size.
- Configure change intensity.
- Start simulation.
- Pause simulation.
- Reset simulation.
- Compare baseline and scenario results.

All scenario metrics must be recalculated from the selected batch.

Clearly label simulated data and keep it separate from original dataset records.

## 17. Dataset Management Module

Provide a dedicated interface for managing public and synthetic datasets.

Display:

- Dataset name.
- Dataset source.
- Download or source URL.
- License.
- Total records.
- Total columns.
- Fraud label availability.
- Missing values.
- Duplicate records.
- Class distribution.
- Date or simulation-step range.
- Upload date.
- Processing status.

Support BankSim as an initial dataset and allow additional dataset adapters for PaySim or connected banking datasets.

Do not merge unrelated datasets without schema mapping and a justified methodology.

Provide a data dictionary explaining each original and engineered feature.

## 18. Database Schema

Use Supabase PostgreSQL.

Create the following tables:

### profiles

- id
- full_name
- email
- role
- created_at

### datasets

- id
- dataset_name
- source_url
- license
- record_count
- upload_date
- processing_status

### customers

- customer_id
- dataset_id
- age_group
- created_at

### merchants

- merchant_id
- dataset_id
- category
- created_at

### transactions

- transaction_id
- dataset_id
- customer_id
- merchant_id
- amount
- category
- simulation_step
- transaction_timestamp
- actual_fraud_label
- is_synthetic
- created_at

### predictions

- id
- transaction_id
- predicted_class
- risk_score
- risk_level
- model_version
- prediction_timestamp
- explanation

### entity_relationships

- id
- source_entity_id
- source_entity_type
- target_entity_id
- target_entity_type
- relationship_type
- relationship_weight

### investigations

- case_id
- transaction_id
- assigned_investigator
- priority
- status
- created_at
- updated_at

### feedback

- feedback_id
- case_id
- transaction_id
- investigator_id
- review_outcome
- confirmed_label
- remarks
- confidence_level
- model_version
- reviewed_at

### drift_logs

- drift_id
- feature_name
- reference_window
- current_window
- drift_statistic
- p_value
- severity
- drift_detected
- detected_at

### model_versions

- model_id
- model_version
- algorithm
- training_date
- precision
- recall
- f1_score
- roc_auc
- pr_auc
- deployment_status

### audit_logs

- id
- user_id
- action
- entity_type
- entity_id
- timestamp

Implement appropriate foreign keys, indexes, dataset-specific unique identifiers and Row Level Security policies.

## 19. Backend API Requirements

Use FastAPI to implement the following REST endpoints:

- GET /api/dashboard/summary
- POST /api/datasets/upload
- GET /api/datasets
- GET /api/datasets/{id}/preview
- GET /api/transactions
- GET /api/transactions/{id}
- POST /api/predict
- POST /api/predict/batch
- GET /api/alerts
- GET /api/investigate/{id}
- GET /api/investigate/{id}/graph
- GET /api/investigate/{id}/timeline
- GET /api/drift
- POST /api/drift/analyze
- GET /api/explain/{id}
- POST /api/assistant/chat
- GET /api/cases
- POST /api/cases
- PATCH /api/cases/{id}
- POST /api/feedback
- GET /api/feedback
- GET /api/models/metrics
- GET /api/models/versions
- POST /api/simulator/run
- GET /api/health
- GET /metrics

Implement request validation, authentication, authorization, structured error handling and appropriate CORS configuration.

Use pagination for large transaction datasets.

## 20. Notifications

Create an in-app notification center.

Notification types:

- Critical-risk transaction detected.
- New suspicious transaction.
- Data drift detected.
- Model performance degradation.
- Investigation case assigned.
- Pending investigator review.
- Dataset processing completed.
- Backend service unavailable.

Allow users to mark notifications as read and navigate to the relevant module.

## 21. Security Requirements

- Supabase authentication.
- Role-based access control.
- Row Level Security.
- Protected API routes.
- Environment variables for credentials.
- Secure backend API key management.
- Input validation.
- CSV file size and schema validation.
- Audit logging.
- Anonymized financial records.
- No unauthorized personally identifiable information.
- No automatic transaction blocking or financial penalties based solely on ML predictions.

## 22. Prototype and Demo Mode

If the actual ML model or backend is not yet connected, create a clearly labelled demo mode using realistic synthetic transaction records.

Provide consistent identifiers across customers, merchants, transactions, predictions and investigations.

Demo mode must support:

- Working navigation.
- Search and filtering.
- Transaction detail views.
- Interactive relationship graphs.
- Scenario selection.
- Simulated drift results.
- Case creation.
- Feedback submission.
- AI assistant interface.
- Model performance visualization.

Clearly display a Demo Mode indicator.

Separate mock data services from real API services so the team can connect FastAPI later without redesigning the frontend.

Do not claim that mocked predictions, drift statistics or AI responses are actual model outputs.

## 23. Project Folder Structure

Organize the project into:

- frontend/
- backend/
- ml_engine/
- datasets/
- investigation/
- monitoring/
- feedback/
- models/
- tests/
- docker/
- docs/

Use reusable frontend components, typed API interfaces and modular backend services.

Provide a .env.example file and README with installation and execution instructions.

## 24. Team Details

Team Name: The Outliers

Team Leader: PTVA

College: Padmabhooshan Vasantraodada Patil Institute of Technology, Budhgaon, Sangli.

Branch: CSE (AIDS)

Year: Third Year

Team Members:

- Prathamesh Sandip Sapkal — AI/ML Engineer
- Tejas Bhagwatrao Taur — Backend Developer
- Vaishnavi Adhik Thorbole — Frontend Developer
- Arati Dhondiram Nikam — Data Engineer

## 25. Final Expected Outcome

Deliver a functional, visually polished and integrated financial crime intelligence prototype.

The primary demonstration workflow should be:

Upload financial transaction dataset → preprocess data → generate fraud predictions → identify suspicious transaction → investigate connected entities → explain prediction → monitor behavioural drift → generate AI investigation summary → collect human feedback → store investigation outcomes for future model evaluation.

Prioritize the four core capabilities: fraud detection, connected investigation, drift monitoring and human feedback.

Ensure every visible button and navigation item performs a meaningful action.

Build a realistic enterprise-grade prototype with reusable components, consistent data, secure integration and a compelling hackathon demonstration experience.