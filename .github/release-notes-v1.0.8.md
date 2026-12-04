- Install updates and roll back from the admin page on Linux. The running service downloads and verifies the release before restarting, and restores the previous version if the new service fails its startup check.
- Keep the selected application version across container recreation when using the same image and persistent data volume. The update page shows the rollback file location and size.

For the first upgrade from v1.0.7 or earlier, install this version using your existing deployment method. Subsequent releases can be installed from the admin page.
