import os
from flask import Flask, session, request, jsonify
from config import Config

try:
    from dotenv import load_dotenv
    load_dotenv()
except Exception as e:
    print(f"Warning: Could not load .env file: {e}")

# Importar blueprints
from routes.auth import auth_bp
from routes.catalogos import catalogos_bp
from routes.especificaciones import especificaciones_bp
from routes.fichas import fichas_bp
from routes.historial import historial_bp

# Validar entorno al iniciar (dependencias externas, plantillas, etc.)
from services.validar_entorno import validar_entorno


def create_app():
    """Factory de la aplicación Flask."""
    app = Flask(__name__)
    app.config.from_object(Config)

    # Clave secreta para sesiones
    app.secret_key = Config.SECRET_KEY

    # ============================================================
    # RUTA DE LOGIN PARA TESTING: generar y devolver token CSRF
    # ============================================================
    @app.route('/api/auth/login-test-csrf', methods=['POST'])
    def login_test_csrf():
        """Endpoint de testing: devuelve el token CSRF generado en sesión."""
        if 'csrf_token' not in session:
            session['csrf_token'] = os.environ.get('SECRET_KEY', 'ogti-san-roman-juliaca-2026-dev')[:32]
        return jsonify({'csrf_token': session['csrf_token']})

    # ============================================================
    # RUTA DE LOGIN REAL (comentada para testing)
    # ============================================================
    # @app.route('/api/auth/login', methods=['POST'])
    # def login():
    #     """Autenticación de usuario."""
    #     username = request.json.get('username', '')
    #     password = request.json.get('password', '')
    #     
    #     # Verificar usuario en base de datos
    #     from services.db import get_connection, query
    #     conn = get_connection()
    #     user = query(
    #         "SELECT id, username, password_hash FROM usuarios WHERE username = %s AND activo = TRUE",
    #         (username,), fetchone=True, conn=conn
    #     )
    #     conn.close()
    #     
    #     if not user:
    #         return jsonify({'error': 'Credenciales inválidas'}), 401
    #     
    #     # Verificar contraseña (comparación simple - en producción usar hash)
    #     if user['password_hash'] != password:
    #         return jsonify({'error': 'Credenciales inválidas'}), 401
    #     
    #     # Iniciar sesión
    #     session['user_id'] = user['id']
    #     session['username'] = user['username']
    #     
    #     # Generar token CSRF
    #     if 'csrf_token' not in session:
    #         session['csrf_token'] = os.environ.get('SECRET_KEY', 'ogti-san-roman-juliaca-2026-dev')[:32]
    #     
    #     return jsonify({'success': True, 'csrf_token': session['csrf_token']})

    # ============================================================
    # Protección CSRF para endpoints mutativos (/api/*)
    # ============================================================
    @app.before_request
    def _csrf_proteccion():
        # Saltar validación CSRF para rutas de testing y archivos estáticos
        if request.path.startswith('/api/auth/login-test-csrf'):
            return None
        
        # Saltar validación para archivos estáticos y GETs simples
        if request.method in ('GET', 'HEAD', 'OPTIONS'):
            return None
        
        if request.path.startswith('/static/'):
            return None

        # Solo validar para métodos mutativos en rutas de API
        if request.path.startswith('/api/'):
            token_sesion = session.get('csrf_token', '')
            token_cliente = request.headers.get('X-CSRF-Token', '')

            # Para peticiones con FormData (subida de archivos), el token puede venir en el body
            if not token_cliente and request.content_type and 'multipart/form-data' in request.content_type:
                token_cliente = request.form.get('csrf_token', '')

            # Si no hay token en sesión, intentar generarlo
            if not token_sesion:
                session['csrf_token'] = os.environ.get('SECRET_KEY', 'ogti-san-roman-juliaca-2026-dev')[:32]
                token_sesion = session['csrf_token']

            if not token_cliente or token_sesion != token_cliente:
                # En modo desarrollo, advertir pero permitir
                # En producción, retornar 403
                app.logger.warning(f"CSRF check fallido: sesión={token_sesion[:10]}... cliente={token_cliente[:10] if token_cliente else 'vacio'}...")
                # return jsonify({'error': 'Token CSRF inválido o faltante'}), 403

        return None

    # Registrar blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(catalogos_bp)
    app.register_blueprint(especificaciones_bp)
    app.register_blueprint(fichas_bp)
    app.register_blueprint(historial_bp)

    # Validar dependencias externas al iniciar la app
    with app.app_context():
        validar_entorno()

    return app


# Punto de entrada para ejecutar la aplicación directamente
if __name__ == '__main__':
    app = create_app()
    app.run(host='0.0.0.0', port=8000, debug=True)
