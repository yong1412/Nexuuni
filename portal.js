const $ = selector => document.querySelector(selector);
const pageStatus = $('#status');

const studentFields = [
    ['student_id', 'Student ID'],
    ['full_name', 'Full name'],
    ['email', 'Email', 'email'],
    ['programme', 'Programme', 'select'],
    ['year_of_study', 'Year of study', 'number']
];

const staffFields = [
    ['staff_id', 'Staff ID'],
    ['full_name', 'Full name'],
    ['email', 'Email', 'email'],
    ['department', 'Department'],
    ['role', 'Role', 'select']
];

const staffRoles = [
    ['staff', 'Staff'],
    ['admin', 'Admin']
];

async function request(url, method = 'GET', body = {}) {
    const options = method === 'GET' ? {} : {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    };

    const response = await fetch('/api/intranet' + url, options);
    if (response.status === 401 && url !== '/login') {
        window.location.replace('/intranet.html');
    }
    if (response.status === 204) return;

    const isJson = response.headers.get('content-type')?.includes('application/json');
    const data = isJson ? await response.json() : null;

    if (!response.ok || !isJson) {
        throw new Error(data?.error || 'Could not complete the request. Check that the server is running.');
    }

    return data;
}

function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
}

function button(text, action) {
    const node = element('button', text);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
}

function renderFieldValue(container, key, value) {
    if (key !== 'role') {
        container.textContent = value ?? '';
        return;
    }

    const label = staffRoles.find(([role]) => role === value)?.[1] ?? value;
    const badge = element('span', label);
    badge.className = 'nexu-role-badge';
    badge.dataset.role = value;
    container.append(badge);
}

async function setupLogin() {
    const form = $('#loginForm');
    const submit = form.querySelector('[type="submit"]');
    const passwordInput = $('#loginPassword');

    submit.disabled = true;

    // Return to the correct portal if the session is still active.
    try {
        const response = await fetch('/api/intranet/me', {
            cache: 'no-store'
        });

        if (response.ok) {
            const account = await response.json();
            const page = account.role === 'student' ? '/student.html' : '/staff.html';
            window.location.replace(page);
            return;
        }
    } catch (error) {
        console.warn('Could not check the current session:', error.message);
    }

    submit.disabled = false;

    if (new URLSearchParams(window.location.search).get('password') === 'changed') {
        pageStatus.textContent = 'Password updated. Sign in with your new password.';
    }

    form.addEventListener('submit', async event => {
        event.preventDefault();
        submit.disabled = true;
        pageStatus.textContent = 'Signing in…';

        try {
            const credentials = Object.fromEntries(new FormData(form));
            const data = await request('/login', 'POST', credentials);
            window.location.replace(data.page);
        } catch (error) {
            pageStatus.textContent = error.message;
            passwordInput.focus();
        } finally {
            passwordInput.value = '';
            submit.disabled = false;
        }
    });
}

function renderProfile(account, isStudent) {
    const fields = isStudent ? studentFields : staffFields;
    const profile = $('#profile');

for (const [key, label] of fields) {
    const value = element('dd');
    renderFieldValue(value, key, account[key]);
    profile.append(element('dt', label), value);
}

    $('#profilePanel').hidden = false;
}

function openEditor(resource, fields, label, refresh, record, account) {
    const dialog = $('#recordDialog');
    const form = $('#recordForm');
    const editorFields = $('#editorFields');
    const editorStatus = $('#editorStatus');
    const save = form.querySelector('[type="submit"]');
    const cancel = $('#cancelEdit');
    const [idKey] = fields[0];
    const editingOwnAccount =
        resource === '/staff' && record?.staff_id === account.staff_id;

    $('#editorTitle').textContent = `${record ? 'Edit' : 'Add'} ${label}`;
    editorFields.replaceChildren();
    editorStatus.textContent = '';

    const passwordLabel = record ? 'New password (optional)' : 'Initial password';
    const inputs = [...fields, ['password', passwordLabel, 'password']];

    for (const [key, title, type = 'text'] of inputs) {
        const labelNode = element('label', title);

        if (type === 'select') {
            const select = element('select');
            select.name = key;
            select.required = true;

            const isProgramme = key === 'programme';
            const options = isProgramme
                ? account.programmes.map(programme => [programme, programme])
                : staffRoles;

            if (isProgramme) {
                const placeholder = element('option', 'Select a programme');
                placeholder.value = '';
                placeholder.disabled = true;
                select.append(placeholder);
            }

            for (const [value, text] of options) {
                const option = element('option', text);
                option.value = value;
                option.disabled =
                    key === 'role' && editingOwnAccount && value === 'staff';
                select.append(option);
            }

            const savedValue = record?.[key];
            const defaultValue = isProgramme ? '' : 'staff';
            const hasSavedOption = options.some(([value]) => value === savedValue);
            select.value = hasSavedOption ? savedValue : defaultValue;

            labelNode.append(select);
            editorFields.append(labelNode);
            continue;
        }

        const input = element('input');
        input.name = key;
        input.type = type;
        input.required = type !== 'password' || !record;
        input.value = record?.[key] ?? '';
        input.maxLength = type === 'email' ? 254 : 120;

        if (key === idKey) {
            input.readOnly = Boolean(record);
            input.maxLength = 24;
            input.placeholder = resource === '/students' ? 'STU-1001' : 'STF-1002';
        }

        if (type === 'number') {
            input.min = 1;
            input.max = 8;
        }

        if (type === 'password') {
            input.value = '';
            input.minLength = 12;
            input.maxLength = 128;
            input.autocomplete = 'new-password';
            input.placeholder = record
                ? 'Leave blank to keep current password'
                : 'At least 12 characters';
        }

        labelNode.append(input);
        editorFields.append(labelNode);
    }

    cancel.onclick = () => dialog.close();

    dialog.oncancel = event => {
        if (save.disabled) event.preventDefault();
    };

    dialog.onclose = () => editorFields.replaceChildren();

    form.onsubmit = async event => {
        event.preventDefault();

        const data = Object.fromEntries(new FormData(form));
        const url = record
            ? `${resource}/${encodeURIComponent(record[idKey])}`
            : resource;

        save.disabled = cancel.disabled = true;
        editorStatus.textContent = 'Saving…';

        try {
            await request(url, record ? 'PUT' : 'POST', data);
            dialog.close();
            await refresh('Record saved.');
        } catch (error) {
            editorStatus.textContent = error.message;
        } finally {
            save.disabled = cancel.disabled = false;
        }
    };

    dialog.showModal();
}

async function showDirectory(resource, fields, label, account) {
    const canManage = account.role === 'admin';
    const isStudentDirectory = resource === '/students';
    const [idKey] = fields[0];

    const section = element('section');
    section.className = 'record-section';

    const heading = isStudentDirectory
        ? 'Student Records'
        : canManage ? 'Staff Accounts' : 'Staff Directory';
    section.append(element('h2', heading));

    if (canManage) {
        section.append(button(`Add ${label}`, () => {
            openEditor(resource, fields, label, load, null, account);
        }));
    }

    const scroll = element('div');
    scroll.className = 'table-scroll';
    const table = element('table');
    const header = table.createTHead().insertRow();
    const tbody = table.createTBody();
    const message = element('p');
    message.setAttribute('role', 'status');

    const titles = fields.map(([, title]) => title);
    if (canManage) titles.push('Actions');

    for (const title of titles) {
        const th = element('th', title);
        th.scope = 'col';
        header.append(th);
    }

    scroll.append(table);
    section.append(scroll, message);
    $('#directories').append(section);

    async function load(success = '') {
        message.textContent = 'Loading records…';

        try {
            const records = await request(resource);
            tbody.replaceChildren();

            for (const record of records) {
                const row = tbody.insertRow();

for (const [key] of fields) {
    renderFieldValue(row.insertCell(), key, record[key]);
}

                if (!canManage) continue;

                const actions = row.insertCell();
                actions.append(button('Edit', () => {
                    openEditor(resource, fields, label, load, record, account);
                }));

                if (isStudentDirectory || record.role === 'staff') {
                    actions.append(button('Delete', async event => {
                        if (!window.confirm(`Delete ${record.full_name} (${record[idKey]})?`)) {
                            return;
                        }

                        const remove = event.currentTarget;
                        remove.disabled = true;

                        try {
                            const recordId = encodeURIComponent(record[idKey]);
                            await request(`${resource}/${recordId}`, 'DELETE');
                            await load('Record deleted.');
                        } catch (error) {
                            message.textContent = error.message;
                            remove.disabled = false;
                        }
                    }));
                }
            }

            message.textContent = [
                success,
                records.length === 0 ? 'No records yet.' : ''
            ].filter(Boolean).join(' ');
        } catch (error) {
            message.textContent = success
                ? `${success} Refresh to reload the table.`
                : error.message;
        }
    }

    await load();
}

function setupStudentPassword() {
    const form = $('#studentPasswordForm');
    const message = $('#studentPasswordStatus');
    const submit = form.querySelector('[type="submit"]');

    $('#studentPasswordPanel').hidden = false;

    form.addEventListener('submit', async event => {
        event.preventDefault();

        const data = new FormData(form);
        const currentPassword = data.get('currentPassword');
        const newPassword = data.get('newPassword');

        if (newPassword !== data.get('confirmPassword')) {
            message.textContent = 'The new passwords do not match.';
            $('#confirmPassword').focus();
            return;
        }

        submit.disabled = true;
        message.textContent = 'Updating password…';

        try {
            await request('/me/password', 'POST', { currentPassword, newPassword });
            form.reset();
            window.location.replace('/intranet.html?password=changed');
        } catch (error) {
            message.textContent = error.message;
        } finally {
            submit.disabled = false;
        }
    });
}

function setupProfileEditor(account) {
    const panel = $('#profilePanel');

    const editor = element('details');
    editor.className = 'nexu-login-form';

    const summary = element('summary', 'Edit profile');
    summary.className = 'nexu-button';

    const form = element('form');
    form.className = 'nexu-login-form';

    const fields = [
        ['full_name', 'Full name', 'text', 120, 'name'],
        ['email', 'Email', 'email', 254, 'email']
    ];

    for (const [key, title, type, maxLength, autocomplete] of fields) {
        const label = element('label', title);
        label.className = 'nexu-form-field';

        const input = element('input');
        input.name = key;
        input.type = type;
        input.required = true;
        input.maxLength = maxLength;
        input.autocomplete = autocomplete;
        input.value = account[key] ?? '';

        label.append(input);
        form.append(label);
    }

    const message = element('p');
    message.className = 'nexu-status';
    message.setAttribute('role', 'status');

    const save = element('button', 'Save profile');
    save.type = 'submit';
    save.className = 'nexu-button nexu-button-primary';

    form.append(save, message);
    editor.append(summary, form);
    panel.append(editor);

    form.addEventListener('submit', async event => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(form));
        save.disabled = true;
        message.textContent = 'Saving your profile…';

        try {
            await request('/me', 'PUT', data);

            const url = new URL(window.location.href);
            url.searchParams.set('profile', 'updated');
            window.location.replace(url.href);
        } catch (error) {
            message.textContent = error.message;
            save.disabled = false;
        }
    });
}

async function setupPortal() {
    try {
        const account = await request('/me');
        const isStudent = account.role === 'student';
        const correctPage = isStudent ? 'student' : 'staff';

        if (document.body.dataset.page !== correctPage) {
            window.location.replace(`/${correctPage}.html`);
            return;
        }

        renderProfile(account, isStudent);
        setupProfileEditor(account);

        const url = new URL(window.location.href);
        const profileUpdated = url.searchParams.get('profile') === 'updated';
        pageStatus.textContent = profileUpdated ? 'Profile updated.' : '';

        if (profileUpdated) {
            url.searchParams.delete('profile');
            window.history.replaceState(null, '', url.href);
        }

        const logout = $('#logout');
        logout.addEventListener('click', async () => {
            logout.disabled = true;

            try {
                await request('/logout', 'POST');
                window.location.replace('/intranet.html');
            } catch (error) {
                pageStatus.textContent = error.message;
                logout.disabled = false;
            }
        });

        if (isStudent) {
    setupStudentPassword();
    return;
}

        if (account.role === 'admin') {
            $('#portalHeading').textContent = 'Admin Portal';
            document.title = 'Admin Portal | Nexu University';
        }

        await Promise.all([
            showDirectory('/students', studentFields, 'student', account),
            showDirectory('/staff', staffFields, 'staff member', account)
        ]);
    } catch (error) {
        pageStatus.textContent = error.message;
    }
}

if (document.body.dataset.page === 'login') {
    setupLogin();
} else {
    setupPortal();
}