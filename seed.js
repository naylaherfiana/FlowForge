const API_BASE = 'http://localhost:3000/api';

async function getOrCreateTenant(name, slug) {
  const listRes = await fetch(`${API_BASE}/tenants`);
  const tenants = await listRes.json();
  const existing = tenants.find(t => t.slug === slug);
  if (existing) {
    console.log(`✓ Tenant already exists: ${existing.name} (${existing.id})`);
    return existing;
  }

  const createRes = await fetch(`${API_BASE}/tenants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, slug }),
  });
  const tenant = await createRes.json();
  if (!tenant.id) throw new Error(JSON.stringify(tenant));
  console.log(`✓ Tenant created: ${tenant.name} (${tenant.id})`);
  return tenant;
}

async function registerUserSafely(tenantId, email, password, name, role) {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId },
    body: JSON.stringify({ email, password, name, role }),
  });
  if (res.status === 409 || res.status === 401) {
    console.log(`✓ User already exists: ${email}`);
    return;
  }
  const user = await res.json();
  if (!user.id) throw new Error(JSON.stringify(user));
  console.log(`✓ User registered: ${user.name} (${user.role})`);
}

async function seed() {
  console.log('🌱 Starting database seeding via API...');

  try {
    // 1. Create a Tenant
    console.log('\nSetting up first tenant...');
    const tenant = await getOrCreateTenant('Acme Corp', 'acme');

    // 2. Register Users for Acme
    console.log('\nRegistering users for Acme...');
    await registerUserSafely(tenant.id, 'admin@acme.com', 'password123', 'Alice Admin', 'admin');
    await registerUserSafely(tenant.id, 'editor@acme.com', 'password123', 'Jane Doe', 'editor');
    await registerUserSafely(tenant.id, 'viewer@acme.com', 'password123', 'Bob Viewer', 'viewer');

    // 2.5 Create Second Tenant (Globex)
    console.log('\nSetting up second tenant...');
    const tenant2 = await getOrCreateTenant('Globex', 'globex');

    await registerUserSafely(tenant2.id, 'admin@globex.com', 'password123', 'Gary Admin', 'admin');

    // 3. Login to get JWT Token
    console.log('\nLogging in...');
    const loginRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-tenant-id': tenant.id,
      },
      body: JSON.stringify({
        email: 'editor@acme.com',
        password: 'password123',
      }),
    });
    const { accessToken } = await loginRes.json();
    if (!accessToken) throw new Error('Failed to login');
    console.log('✓ Login successful, token acquired');

    // 4. Create a Workflow Definition (A branching DAG)
    console.log('\nCreating workflow definition...');
    const listWfRes = await fetch(`${API_BASE}/workflows?search=Order+Processing+Pipeline`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'x-tenant-id': tenant.id,
      }
    });
    const listWf = await listWfRes.json();
    let workflow = listWf.data?.find(w => w.name === 'Order Processing Pipeline');

    if (workflow) {
      console.log(`✓ Workflow already exists: ${workflow.name} (${workflow.id})`);
    } else {
      const workflowRes = await fetch(`${API_BASE}/workflows`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'x-tenant-id': tenant.id,
        },
        body: JSON.stringify({
          name: 'Order Processing Pipeline',
          description: 'Fetches orders, checks credit, delays shipping, and notifies customer.',
          steps: [
            {
              id: 'fetch_order',
              name: 'Fetch Order Data',
              type: 'http',
              config: { url: 'https://api.acme.com/orders/next', method: 'GET' },
              dependsOn: [],
              retryPolicy: { maxRetries: 3, initialDelayMs: 500 },
            },
            {
              id: 'check_fraud',
              name: 'Fraud Check',
              type: 'script',
              config: { script: 'fraud-check.sh --input order' },
              dependsOn: ['fetch_order'],
            },
            {
              id: 'hold_for_clearance',
              name: 'Clearance Hold',
              type: 'delay',
              config: { durationMs: 3000 },
              dependsOn: ['check_fraud'],
            },
            {
              id: 'ship_order',
              name: 'Ship Package',
              type: 'http',
              config: { url: 'https://api.shipper.com/orders', method: 'POST' },
              dependsOn: ['hold_for_clearance'],
            },
          ],
          globalTimeoutMs: 60000,
          changeNote: 'Initial release',
        }),
      });
      workflow = await workflowRes.json();
      if (!workflow.id) throw new Error(JSON.stringify(workflow));
      console.log(`✓ Workflow created: ${workflow.name} (${workflow.id})`);
    }

    // 5. Trigger Workflow Runs
    console.log('\nTriggering executions...');
    for (let i = 0; i < 3; i++) {
      const runRes = await fetch(`${API_BASE}/workflows/${workflow.id}/runs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'x-tenant-id': tenant.id,
        },
        body: JSON.stringify({}),
      });
      const run = await runRes.json();
      console.log(`✓ Run triggered: ID ${run.id} (Status: ${run.status})`);
    }

    console.log('\n🎉 Seeding complete!');
    console.log('\nConfiguration values for frontend local storage:');
    console.log(`Token:  ${accessToken}`);
    console.log(`Tenant: ${tenant.id}`);
  } catch (error) {
    console.error('❌ Error during seeding:', error);
  }
}

seed();
