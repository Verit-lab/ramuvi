-- Additive catalog expansion; existing identities and defaults remain valid.
alter table classrooms drop constraint ck_classrooms_theme_icon;
alter table classrooms add constraint ck_classrooms_theme_icon
    check (theme_icon in ('code', 'terminal', 'database', 'network', 'computer', 'project', 'business', 'math',
        'security', 'food', 'health', 'education', 'design', 'languages', 'environment', 'industry'));
