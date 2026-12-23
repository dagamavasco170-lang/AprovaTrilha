package br.com.editalradar.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.jan.supabase.auth.status.SessionStatus
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch

internal class NativeAuthSubmissionGate {
    private var active = false

    fun tryAcquire(): Boolean {
        if (active) return false
        active = true
        return true
    }

    fun release() {
        active = false
    }
}

internal enum class NativeAppDestination(
    val route: String,
    val label: String,
    val glyph: String,
) {
    HOME("inicio", "Início", "⌂"),
    CONTESTS("concursos", "Concursos", "▦"),
    STUDY("estudos", "Estudos", "◷"),
    FAVORITES("favoritos", "Favoritos", "♡"),
    COMPARE("comparar", "Comparar", "⇄"),
    ACCOUNT("conta", "Conta", "♙"),
    ;

    companion object {
        fun fromPage(page: String): NativeAppDestination? =
            when (page) {
                "inicio" -> HOME
                "concursos", "detalhes" -> CONTESTS
                "estudos" -> STUDY
                "favoritos" -> FAVORITES
                "comparar" -> COMPARE
                else -> null
            }
    }
}

@Suppress("ktlint:standard:function-naming")
@Composable
internal fun NativeAppNavigationBar(
    selectedRoute: String,
    darkTheme: Boolean,
    onDestinationSelected: (NativeAppDestination) -> Unit,
) {
    MaterialTheme(colorScheme = if (darkTheme) darkColorScheme() else lightColorScheme()) {
        NavigationBar(
            modifier = Modifier.fillMaxWidth(),
            containerColor = MaterialTheme.colorScheme.surface,
            contentColor = MaterialTheme.colorScheme.onSurface,
            windowInsets = WindowInsets(0, 0, 0, 0),
        ) {
            NativeAppDestination.entries.forEach { destination ->
                NavigationBarItem(
                    selected = selectedRoute == destination.route,
                    onClick = { onDestinationSelected(destination) },
                    icon = {
                        Text(
                            text = destination.glyph,
                            style = MaterialTheme.typography.titleMedium,
                        )
                    },
                    label = {
                        Text(
                            text = destination.label,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = MaterialTheme.typography.labelSmall,
                        )
                    },
                    alwaysShowLabel = true,
                )
            }
        }
    }
}

@Suppress("ktlint:standard:function-naming")
@Composable
internal fun NativeEmailPasswordAuthScreen(
    auth: NativeEmailPasswordAuth?,
    darkTheme: Boolean,
    onBack: () -> Unit,
    googleOAuthStatus: String = "",
    googleOAuthError: Boolean = false,
) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var isSignUp by remember { mutableStateOf(false) }
    var isLoading by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf("") }
    var statusMessage by remember { mutableStateOf("") }
    var googleLoading by remember { mutableStateOf(false) }
    var googleError by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val sessionStatus by NativeSupabaseClientProvider.sessionStatus().collectAsState(initial = null)
    val authenticatedSession = sessionStatus as? SessionStatus.Authenticated
    var signOutError by remember { mutableStateOf("") }
    var signOutLoading by remember { mutableStateOf(false) }
    val authSubmissionGate = remember { NativeAuthSubmissionGate() }

    MaterialTheme(colorScheme = if (darkTheme) darkColorScheme() else lightColorScheme()) {
        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            TextButton(onClick = onBack, enabled = !isLoading) {
                Text("Voltar")
            }
            Text(
                text =
                    if (authenticatedSession != null) {
                        "Sua conta"
                    } else if (isSignUp) {
                        "Criar sua conta"
                    } else {
                        "Entrar no AprovaTrilha"
                    },
                style = MaterialTheme.typography.headlineSmall,
            )
            Text(
                text =
                    if (authenticatedSession != null) {
                        "Sua autenticação nativa está ativa neste dispositivo."
                    } else {
                        "Use seu e-mail e senha para acessar sua conta com autenticação nativa."
                    },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (auth == null) {
                Text(
                    text =
                        "A autenticação nativa não está configurada neste build. " +
                            "O acesso pela versão web continua disponível.",
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodyMedium,
                )
            } else if (authenticatedSession != null) {
                Text(
                    text = "Conta conectada com sucesso",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.primary,
                )
                Text(
                    text = authenticatedSession.session.user?.email ?: "Conta Google autenticada",
                    style = MaterialTheme.typography.bodyLarge,
                )
                Text(
                    text =
                        "Sua sessão nativa está ativa e protegida neste dispositivo. " +
                            "As demais áreas ainda estão em migração e podem continuar usando a sessão web.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (signOutError.isNotBlank()) {
                    Text(signOutError, color = MaterialTheme.colorScheme.error)
                }
                Button(
                    onClick = {
                        if (authSubmissionGate.tryAcquire()) {
                            signOutLoading = true
                            scope.launch(start = CoroutineStart.UNDISPATCHED) {
                                signOutError = ""
                                try {
                                    auth.signOut()
                                } catch (exception: CancellationException) {
                                    throw exception
                                } catch (_: Exception) {
                                    signOutError = "Não foi possível sair da conta. Tente novamente."
                                } finally {
                                    signOutLoading = false
                                    authSubmissionGate.release()
                                }
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !signOutLoading,
                ) {
                    if (signOutLoading) {
                        CircularProgressIndicator()
                    } else {
                        Text("Sair da conta")
                    }
                }
                TextButton(onClick = onBack, modifier = Modifier.fillMaxWidth()) {
                    Text("Voltar ao aplicativo")
                }
            } else {
                Button(
                    onClick = {
                        if (authSubmissionGate.tryAcquire()) {
                            googleLoading = true
                            scope.launch(start = CoroutineStart.UNDISPATCHED) {
                                googleError = ""
                                try {
                                    NativeSupabaseClientProvider.signInWithGoogle()
                                } catch (exception: CancellationException) {
                                    throw exception
                                } catch (_: Exception) {
                                    googleError = "Não foi possível iniciar o acesso com Google. Tente novamente."
                                } finally {
                                    googleLoading = false
                                    authSubmissionGate.release()
                                }
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !isLoading && !googleLoading,
                ) {
                    if (googleLoading) {
                        CircularProgressIndicator()
                    } else {
                        Text("Continuar com Google")
                    }
                }
                if (googleError.isNotBlank()) {
                    Text(googleError, color = MaterialTheme.colorScheme.error)
                }
                if (googleOAuthError) {
                    Text(
                        "Não foi possível concluir o acesso com Google. Tente novamente.",
                        color = MaterialTheme.colorScheme.error,
                    )
                }
                if (googleOAuthStatus.isNotBlank()) {
                    Text(googleOAuthStatus, color = MaterialTheme.colorScheme.primary)
                }
                OutlinedTextField(
                    value = email,
                    onValueChange = {
                        email = it
                        errorMessage = ""
                        statusMessage = ""
                    },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !isLoading && !googleLoading,
                    label = { Text("E-mail") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                )
                OutlinedTextField(
                    value = password,
                    onValueChange = {
                        password = it
                        errorMessage = ""
                        statusMessage = ""
                    },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !isLoading && !googleLoading,
                    label = { Text("Senha") },
                    singleLine = true,
                    trailingIcon = {
                        TextButton(
                            onClick = { passwordVisible = !passwordVisible },
                            enabled = !isLoading && !googleLoading,
                        ) {
                            Text(if (passwordVisible) "Ocultar" else "Mostrar")
                        }
                    },
                    visualTransformation =
                        if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                )
                if (errorMessage.isNotBlank()) {
                    Text(errorMessage, color = MaterialTheme.colorScheme.error)
                }
                if (statusMessage.isNotBlank()) {
                    Text(statusMessage, color = MaterialTheme.colorScheme.primary)
                }
                Button(
                    onClick = {
                        if (authSubmissionGate.tryAcquire()) {
                            isLoading = true
                            scope.launch(start = CoroutineStart.UNDISPATCHED) {
                                errorMessage = ""
                                statusMessage = ""
                                try {
                                    if (isSignUp) {
                                        auth.signUp(email, password)
                                        statusMessage =
                                            "Cadastro enviado. Se a confirmação de e-mail estiver ativa, " +
                                            "confirme o endereço antes de entrar."
                                    } else {
                                        auth.signIn(email, password)
                                        statusMessage =
                                            "Login nativo concluído. As demais áreas ainda usam o acesso web " +
                                            "durante a migração."
                                    }
                                } catch (exception: CancellationException) {
                                    throw exception
                                } catch (_: Exception) {
                                    errorMessage =
                                        if (isSignUp) {
                                            "Não foi possível criar a conta. Confira os dados e tente novamente."
                                        } else {
                                            "Não foi possível entrar. Confira o e-mail, a senha e sua conexão."
                                        }
                                } finally {
                                    isLoading = false
                                    authSubmissionGate.release()
                                }
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !isLoading && !googleLoading && email.isNotBlank() && password.isNotBlank(),
                ) {
                    if (isLoading) {
                        CircularProgressIndicator()
                    } else {
                        Text(if (isSignUp) "Criar conta" else "Entrar")
                    }
                }
                TextButton(
                    onClick = {
                        isSignUp = !isSignUp
                        errorMessage = ""
                        statusMessage = ""
                    },
                    enabled = !isLoading && !googleLoading,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text =
                            if (isSignUp) {
                                "Já tenho uma conta · Entrar"
                            } else {
                                "Ainda não tenho conta · Criar conta"
                            },
                    )
                }
            }
        }
    }
}
