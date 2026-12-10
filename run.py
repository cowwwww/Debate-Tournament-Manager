#!/usr/bin/env python3
"""
Simple script to run the ADA Debate project via a local python webserver.
This serves the 'dist' directory as the root folder.
Since Vite outputs a Single Page Application, it handles the UI routing via index.html.
"""

import os
import sys
import http.server
import socketserver

PORT = 8000
DIRECTORY = os.path.join(os.path.dirname(__file__), 'tournament-frontend', 'dist')

class SPADirectoryHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def do_GET(self):
        # Allow requests to root, assets, files.
        requested_path = self.translate_path(self.path)
        if not os.path.exists(requested_path):
            # For SPA routing: fallback to index.html if file doesn't exist
            self.path = '/'
        super().do_GET()

def main():
    if not os.path.exists(DIRECTORY):
        print(f"Error: Could not find build directory '{DIRECTORY}'")
        print("Please run 'npm install' and 'npm run build' inside 'tournament-frontend' first.")
        sys.exit(1)

    print(f"Starting server at http://localhost:{PORT}")
    print(f"Serving directory: {DIRECTORY}")
    print("Press Ctrl+C to stop.")
    
    # Allow port to be reused immediately after stopping
    socketserver.TCPServer.allow_reuse_address = True
    
    with socketserver.TCPServer(("", PORT), SPADirectoryHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down server...")

if __name__ == "__main__":
    main()
