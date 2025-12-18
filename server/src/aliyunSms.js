import Dysmsapi20170525 from '@alicloud/dysmsapi20170525';
import OpenApi from '@alicloud/openapi-client';

export function createAliyunSmsClient({
  accessKeyId,
  accessKeySecret,
  region,
  endpoint
}) {
  const OpenApiMod = OpenApi?.default || OpenApi;
  const config = new OpenApiMod.Config({
    accessKeyId,
    accessKeySecret
  });

  // region 在部分 SDK 版本里是可选的，但保留配置更清晰
  config.regionId = region;
  config.endpoint = endpoint;

  const DysmsapiMod = Dysmsapi20170525?.default || Dysmsapi20170525;
  return new DysmsapiMod(config);
}

export async function sendAliyunSms({
  client,
  phone,
  signName,
  templateCode,
  templateParam
}) {
  // 兼容不同版本 SDK 的命名：sendSms / sendSmsWithOptions
  const SendSmsRequest =
    Dysmsapi20170525?.SendSmsRequest ||
    Dysmsapi20170525?.default?.SendSmsRequest;

  if (typeof SendSmsRequest !== 'function') {
    throw new Error('阿里云短信 SDK 初始化失败：SendSmsRequest 不存在');
  }

  const req = new SendSmsRequest({
    phoneNumbers: phone,
    signName,
    templateCode,
    templateParam: JSON.stringify(templateParam)
  });

  if (typeof client.sendSmsWithOptions === 'function') {
    const runtime = {};
    return await client.sendSmsWithOptions(req, runtime);
  }

  return await client.sendSms(req);
}
