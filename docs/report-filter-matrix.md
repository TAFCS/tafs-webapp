# Report filter matrix

TAFSD-852 audit of the Student, Financial and EC report pages and their export parameters. The Defaulters layout is shared. Its debtor criteria belong only to Defaulters. A user's tile and action grants and campus, class and section restrictions apply independently of the filters below.

## Financial reports

The **student filters** are campus, class, section, student status (including former students), segment, endowment, complementary, graduation class and graduation year. The student picker uses C.C. numbers.

| Report | Period | Applicable filters |
| --- | --- | --- |
| Defaulters | Live cutoff or saved day and list, optional comparison | Student filters, one student, months behind from/to, severity, outstanding fee month and last billed month on the live list. Historical views use their saved data and supported filters. |
| Fee Heads and rollups | Fee dates | Student filters, multiple students, fee status. Snapshots cover whole classes. |
| Consolidated Fee Position | Fee Heads period | Fee Heads selection plus optional unbilled fees after leaving |
| Deposits and Consolidated Recoveries | Deposit dates | Student filters, multiple students, method and bank. Recoveries can break down receipts by month and head. |
| Collections and summary | Receipt dates | Student filters, multiple students, method, bank and payment group. Arrears describe a payment allocation, independent of debtor status today. |
| Fee Matrix | Fee months | Student filters, one student, fee status |
| UBL reconciliation | Paid at UBL | Status, channel and transaction, student, voucher or receipt search. Requires full scope because settlement lines may have no student. |
| UBL API log | Received dates | Request type, response code and C.C., consumer number or transaction search |

On the four affected pages the URL holds filter state. Loading an old link drops the retired fields. Changing filters, clearing them and applying quick reports use only the page schema. Clearing the student and extra filters leaves the selected period. Local export preferences hold presentation choices. The backend discards the five retired prefixed parameters before validation, including on snapshot creation and exports. Other unexpected fields still fail validation. Period comparisons and local sorting do not change export scope.

## Student reports

**Class scope** below means campus, class and section.

| Report | Applicable criteria |
| --- | --- |
| Strength | Class scope, house, gender and student status |
| Special categories | Strength filters plus siblings, category and time until assignment ends |
| Admissions and withdrawals | Dates, campus and class |
| At a glance | Dates, class scope and action |
| Admissions funnel | Booking dates, campus and class |
| Daily attendance | Date and class scope, campus required on page |
| Attendance by cycle | Cycle dates and class scope, campus and class required on page. Search within loaded students is local. |
| Not enrolled check-ins | Dates, class scope, segment and student search |
| Missing documents | Class scope, required document, status and student search |
| Document activity | Class scope and action |
| Exam documents | Campus, class and schedule search, then the selected schedule and issue run |

## EC financial reports

| Report | Applicable criteria |
| --- | --- |
| Summary | Campus, class, section, fee heads and academic years |
| Outstanding | Summary filters, search and voucher state (open or lapsed) |
| Payments | Summary filters, search, payment method and paid dates |

EC voucher state is specific to EC outstanding balances. No Student or EC report imports the retired debtor criteria. The audit found no additional debtor filters to remove.
