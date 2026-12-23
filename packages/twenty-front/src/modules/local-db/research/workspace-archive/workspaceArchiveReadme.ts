export const WORKSPACE_ARCHIVE_README = `# Researcher workspace

This folder is a complete copy of a Researcher workspace, and works as a Git
repository. To open it in the app, choose **Workspace backup**, then **Import
workspace**, and pick the ZIP. If you unpacked it, zip the folder again first.

- \`papers/\` has one folder per paper: \`paper.json\`, sections as Markdown,
  figures as image files with their chart specifications, tables and equations
  as text, and \`references.json\`.
- \`workspace/\` has everything that belongs to no single paper: projects,
  datasets, journal templates, grants, applications, notes and tasks.
- \`history/\` has every save point and the older versions they need.
- \`researcher-workspace.json\` lists every file with its checksum. The app
  refuses an import when a file no longer matches, so make changes in the app
  and export again.

A record with a \`deletedAt\` was deleted in the app and can be brought back.
\`record-details.json\` holds the times and authors of changes, kept apart so
that the other files change only when the work does. Sign-in details, access
tokens and connected accounts are never included.
`;

// Any change to line endings would break the checksums.
export const WORKSPACE_ARCHIVE_ATTRIBUTES = '* -text\n';
