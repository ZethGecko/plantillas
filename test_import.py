#!/home/arman/Documentos/proyectos/Sistema_OGTI/venv/bin/python3
import sys
sys.path.insert(0, '/home/arman/Documentos/proyectos/Sistema_OGTI')

# Activate virtual environment
activate_env = '/home/arman/Documentos/proyectos/Sistema_OGTI/venv/bin/activate_this.py'
with open(activate_env) as f:
    exec(f.read(), {'__file__': activate_env})

import app
print("App imported successfully!")
print("Flask app created:", app.create_app() if hasattr(app, 'create_app') else app.app)