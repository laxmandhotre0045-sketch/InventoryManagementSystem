-- F24: approval rules and requests.
-- A rule says when a document needs someone's OK (amount / discount / value above a limit)
-- and who may give it (a role; the Owner always may). PURCHASE_ORDER rules decide who can
-- approve a PO and which small POs approve themselves; SALES_ORDER and STOCK_ADJUSTMENT rules
-- hold the action in approval_requests until someone allowed decides.
CREATE TABLE approval_rules (
    id                 BIGINT        NOT NULL AUTO_INCREMENT,
    company_id         BIGINT        NOT NULL,
    name               VARCHAR(120)  NOT NULL,
    doc_type           VARCHAR(30)   NOT NULL,
    condition_type     VARCHAR(20)   NOT NULL,
    threshold          DECIMAL(15,2) NOT NULL DEFAULT 0,
    approver_role      VARCHAR(60)   NULL,
    no_self_approval   BIT(1)        NOT NULL DEFAULT b'1',
    active             BIT(1)        NOT NULL DEFAULT b'1',
    created_by         VARCHAR(150)  NULL,
    created_at         DATETIME(6)   NOT NULL,
    PRIMARY KEY (id),
    KEY idx_approval_rules (company_id, doc_type, active)
);

CREATE TABLE approval_requests (
    id           BIGINT        NOT NULL AUTO_INCREMENT,
    company_id   BIGINT        NOT NULL,
    doc_type     VARCHAR(30)   NOT NULL,
    doc_id       BIGINT        NULL,
    doc_ref      VARCHAR(60)   NULL,
    title        VARCHAR(250)  NOT NULL,
    amount       DECIMAL(15,2) NULL,
    reason       VARCHAR(300)  NULL,
    rule_ids     VARCHAR(200)  NULL,
    payload      TEXT          NULL,
    status       VARCHAR(12)   NOT NULL DEFAULT 'PENDING',
    requested_by VARCHAR(150)  NOT NULL,
    requested_at DATETIME(6)   NOT NULL,
    decided_by   VARCHAR(150)  NULL,
    decided_at   DATETIME(6)   NULL,
    comment      VARCHAR(500)  NULL,
    PRIMARY KEY (id),
    KEY idx_approval_requests (company_id, status, requested_at)
);
