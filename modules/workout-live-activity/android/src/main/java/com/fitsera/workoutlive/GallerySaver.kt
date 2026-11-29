package com.fitsera.workoutlive

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import java.io.File

/**
 * Saves an image the app made (the walk / run share card) into Pictures/Fitsera.
 * Uses MediaStore on Android 10+, which needs no storage or photo permission, so the app
 * doesn't have to ask to read the person's photos (a Google Play policy requirement).
 */
object GallerySaver {
  /** Returns the new item's content URI. Throws on Android 9 and older (no permission-free way). */
  fun save(context: Context, path: String): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw IllegalStateException("UNSUPPORTED")
    val file = File(Uri.parse(path).path ?: path)
    if (!file.exists()) throw IllegalArgumentException("Image not found")
    val ext = file.extension.lowercase().ifEmpty { "png" }
    val mime = if (ext == "jpg" || ext == "jpeg") "image/jpeg" else "image/png"
    val values = ContentValues().apply {
      put(MediaStore.Images.Media.DISPLAY_NAME, "Fitsera_${System.currentTimeMillis()}.$ext")
      put(MediaStore.Images.Media.MIME_TYPE, mime)
      put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Fitsera")
      put(MediaStore.Images.Media.IS_PENDING, 1)
    }
    val resolver = context.contentResolver
    val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
      ?: throw IllegalStateException("Could not create the image")
    try {
      resolver.openOutputStream(uri)?.use { out -> file.inputStream().use { it.copyTo(out) } }
        ?: throw IllegalStateException("Could not write the image")
      values.clear()
      values.put(MediaStore.Images.Media.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
    } catch (e: Exception) {
      resolver.delete(uri, null, null)
      throw e
    }
    return uri.toString()
  }
}
