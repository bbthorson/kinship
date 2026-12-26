package app.kinship.contacts

import android.net.Uri
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The bridge to JavaScript. Kept to text in and text out: everything else is tested without it. */
class ContactStoreModule : Module() {
  private val contactStore by lazy { ContactStore(appContext.reactContext ?: throw Exceptions.ReactContextLost()) }
  private val store by lazy { ContactJson(contactStore) }
  private lateinit var pickPhotoLauncher: AppContextActivityResultLauncher<PickPhotoInput, Uri?>

  override fun definition() = ModuleDefinition {
    Name("KinshipContactStore")

    AsyncFunction("read") Coroutine { contactId: String -> onIo { store.read(contactId) } }

    AsyncFunction("save") Coroutine { contactId: String, plan: String -> onIo { store.save(contactId, plan) } }

    AsyncFunction("create") Coroutine { plan: String -> onIo { store.create(plan) } }

    AsyncFunction("delete") Coroutine { contactId: String, plan: String -> onIo { store.delete(contactId, plan) } }

    AsyncFunction("star") Coroutine { contactId: String, starred: Boolean -> onIo { store.star(contactId, starred) } }

    AsyncFunction("join") Coroutine { plan: String -> onIo { store.join(plan) } }

    AsyncFunction("separate") Coroutine { plan: String -> onIo { store.separate(plan) } }

    AsyncFunction("members") Coroutine { -> onIo { store.members() } }

    AsyncFunction("accounts") Coroutine { -> onIo { store.accounts() } }

    AsyncFunction("pickPhoto") Coroutine { ->
      val uri = pickPhotoLauncher.launch(PickPhotoInput()) ?: return@Coroutine null
      onIo { contactStore.stagePhoto(uri) }
    }

    RegisterActivityContracts {
      pickPhotoLauncher = registerForActivityResult(PickPhotoContract())
    }
  }

  private suspend fun <T> onIo(work: () -> T): T = withContext(Dispatchers.IO) {
    try {
      work()
    } catch (e: ChangedMeanwhileException) {
      throw CodedException("ERR_CHANGED", e.message, e)
    } catch (e: NotEditableException) {
      throw CodedException("ERR_NOT_EDITABLE", e.message, e)
    }
  }
}
