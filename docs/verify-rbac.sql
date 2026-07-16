-- ==============================================================================
-- FlowForge: RBAC and Tenant Isolation Verification
-- ==============================================================================

-- 1. List all users, their roles, and which tenant they belong to
SELECT 
    t.name AS "Tenant",
    u.name AS "User Name",
    u.email AS "Email",
    u.role AS "Role"
FROM 
    users u
JOIN 
    tenants t ON u."tenantId" = t.id
ORDER BY 
    t.name, u.role;

-- 2. Verify Cross-Tenant Isolation (Logical Check)
-- The application layer (NestJS + TypeORM) automatically appends `tenantId = ?`
-- to all queries based on the JWT token.
-- If a user from Tenant A (e.g. Acme) tries to access a workflow from Tenant B (e.g. Globex),
-- the generated query looks like this:
-- 
-- SELECT * FROM workflows 
-- WHERE id = 'uuid-from-globex' AND "tenantId" = 'uuid-for-acme';
--
-- This will always return 0 rows (404 Not Found), preventing cross-tenant access.

-- 3. List all workflows by Tenant
SELECT 
    t.name AS "Tenant",
    w.name AS "Workflow Name",
    w."currentVersion" AS "Version"
FROM 
    workflows w
JOIN 
    tenants t ON w."tenantId" = t.id
ORDER BY 
    t.name;
