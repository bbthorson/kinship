package app.kinship.contacts

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.ext.SdkExtensions
import android.provider.MediaStore
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.Serializable

class PickPhotoInput : Serializable

/** Opens Android's Photo Picker when available, or the system document picker otherwise. Needs no storage permission. */
class PickPhotoContract : AppContextActivityResultContract<PickPhotoInput, Uri?> {
  override fun createIntent(context: Context, input: PickPhotoInput): Intent =
    if (canUsePhotoPicker()) Intent(MediaStore.ACTION_PICK_IMAGES).apply { type = "image/*" }
    else Intent(Intent.ACTION_GET_CONTENT).apply {
      type = "image/*"
      addCategory(Intent.CATEGORY_OPENABLE)
    }

  override fun parseResult(input: PickPhotoInput, resultCode: Int, intent: Intent?): Uri? =
    if (resultCode == Activity.RESULT_OK) intent?.data else null

  private fun canUsePhotoPicker(): Boolean =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ||
      (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && SdkExtensions.getExtensionVersion(Build.VERSION_CODES.R) >= 2)
}
