import {
  addChannel,
  channelIdFromPage,
  channelNameFromFeed,
  handleUrl,
  readChannelRequest,
  removeChannel,
} from '../../src/core/lessons/channels'

/** The config file with the channel from a request added or removed. Asks YouTube for id and name. */
export async function changeChannels(
  config: string,
  request: string,
  fetcher: typeof fetch,
): Promise<string> {
  const read = readChannelRequest(request)
  if (!read) throw new Error('that is not a channel request')
  const get = async (url: string) => {
    const response = await fetcher(url, { headers: { 'Accept-Language': 'en' } })
    if (!response.ok)
      throw new Error(`YouTube does not know this channel (HTTP ${response.status})`)
    return response.text()
  }
  const { channel, action } = read
  const id = 'id' in channel ? channel.id : channelIdFromPage(await get(handleUrl(channel.handle)))
  if (!id) throw new Error('the channel page has no id')
  if (action === 'remove') return removeChannel(config, id)
  // The feed is what the weekly run reads, so a channel without one is of no use.
  const name = channelNameFromFeed(
    await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`),
  )
  if (!name) throw new Error('the channel has no feed')
  return addChannel(config, id, name)
}
